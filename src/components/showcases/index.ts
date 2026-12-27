import type { ComponentType } from 'react';

import { AgentConsoleShowcase } from './agent-console';
import { AllLookDifferentShowcase } from './all-look-different';
import { C2kShowcase } from './c2k';
import { CorneShowcase } from './corne';
import { DotfilesShowcase } from './dotfiles';
import { FluxGauntletShowcase } from './flux-gauntlet';
import { LightningCloudShowcase } from './lightning-cloud';
import { MaiaShowcase } from './maia';
import { ParleyShowcase } from './parley';
import { SelectaShowcase } from './selecta';
import { SpotifyDlShowcase } from './spotify-dl';
import { SpotifyMacroShowcase } from './spotify-macro';
import { StatuslineShowcase } from './statusline';

/** Projects with a full interactive showcase, by project id. */
export const SHOWCASES: Partial<Record<string, ComponentType>> = {
  maia: MaiaShowcase,
  c2k: C2kShowcase,
  dotfiles: DotfilesShowcase,
  statusline: StatuslineShowcase,
  spotify: SpotifyMacroShowcase,
  spotifydl: SpotifyDlShowcase,
  selecta: SelectaShowcase,
  flux: FluxGauntletShowcase,
  corne: CorneShowcase,
  lightning: LightningCloudShowcase,
  console: AgentConsoleShowcase,
  alldifferent: AllLookDifferentShowcase,
  parley: ParleyShowcase,
};
