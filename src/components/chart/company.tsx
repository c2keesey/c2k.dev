import { MaiaShowcase } from '@/components/showcases/maia';
import { COMPANY } from '@/lib/company';
import { Landmark } from './landmark';
import { OFFICE } from './places';

/** The company, at the office in the Mission. Its own swells stay lit while it is open. */
export function Company() {
  return (
    <Landmark slot="company" place={OFFICE} label="My Company" title={COMPANY} color="var(--cyan)" swells={COMPANY}>
      <MaiaShowcase />
    </Landmark>
  );
}
