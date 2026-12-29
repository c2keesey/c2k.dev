import { BerkeleyShowcase } from '@/components/showcases/berkeley';
import { Landmark } from './landmark';
import { CAMPUS } from './places';

/** UC Berkeley, on campus */
export function School() {
  return (
    <Landmark slot="school" place={CAMPUS} label="My School" title="UC Berkeley" color="var(--gold)">
      <BerkeleyShowcase />
    </Landmark>
  );
}
