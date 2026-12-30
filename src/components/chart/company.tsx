import { MaiaShowcase } from '@/components/showcases/maia';
import { COMPANY } from '@/lib/company';
import { Landmark } from './landmark';
import { OFFICE } from './places';
import { MaiaMark } from './symbols';

/** The company, at the office in the Mission. Its own swells stay lit while it is open. */
export function Company() {
  return (
    <Landmark
      slot="company"
      place={OFFICE}
      name={COMPANY}
      note="Founder, CTO"
      hint="Ask about SF"
      symbol={
        <svg width="18" height="15" viewBox="-14 -23.33 28 23.33" className="mb-0.5">
          <MaiaMark />
        </svg>
      }
      className="text-cyan"
      swells={COMPANY}
    >
      <MaiaShowcase />
    </Landmark>
  );
}
