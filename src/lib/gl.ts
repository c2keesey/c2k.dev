/**
 * Building shaders without holding up the page. A graphics chip that has not seen a shader
 * before takes up to a third of a second over it, and asking whether it is done waits until it
 * is. Browsers that can say so without waiting have an extension for it.
 */
export function buildProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  const polite = gl.getExtension('KHR_parallel_shader_compile');

  return {
    /** Resolves once `take` will not have to wait */
    ready: () =>
      new Promise<void>((resolve) => {
        const look = () => {
          const busy = polite && !gl.isContextLost() && !gl.getProgramParameter(program, polite.COMPLETION_STATUS_KHR);
          if (busy) requestAnimationFrame(look);
          else resolve();
        };
        look();
      }),
    /** The program, in use. Null if it could not be built. */
    take(): WebGLProgram | null {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s)));
        return null;
      }
      gl.useProgram(program);
      return program;
    },
  };
}
