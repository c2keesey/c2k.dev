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
      symbol={<MaiaMark />}
      reach={14}
      className="text-cyan-hover"
      swells={COMPANY}
    >
      <MaiaShowcase />
    </Landmark>
  );
}
