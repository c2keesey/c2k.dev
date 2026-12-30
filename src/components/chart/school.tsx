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
      hint="Walk the maze"
      symbol={<Campanile />}
      reach={7}
      lift={8}
      className="text-(--gold)"
    >
      <BerkeleyShowcase />
    </Landmark>
  );
}
