import { BerkeleyShowcase } from '@/components/showcases/berkeley';
import { Landmark } from './landmark';
import { CAMPUS } from './places';
import { Campanile } from './symbols';

/** UC Berkeley, by the tower in the middle of campus */
export function School() {
  return (
    <Landmark
      slot="school"
      place={CAMPUS}
      name="UC Berkeley"
      note="EECS, 2018–2022"
      hint="Look inside my processor"
      symbol={
        <svg width="9" height="29" viewBox="-7 -45 14 45">
          <Campanile />
        </svg>
      }
      className="text-(--gold)"
    >
      <BerkeleyShowcase />
    </Landmark>
  );
}
