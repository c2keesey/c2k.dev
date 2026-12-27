export interface Spot {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** The nearest point of CDIP's nearshore wave model */
  model: string;
}

/** Where people surf, north to south */
export const SPOTS: Spot[] = [
  { id: 'bolinas', name: 'Bolinas', lat: 37.9035, lon: -122.683, model: 'MA145' },
  { id: 'stinson', name: 'Stinson Beach', lat: 37.8965, lon: -122.641, model: 'MA123' },
  { id: 'rodeo', name: 'Rodeo Beach', lat: 37.8312, lon: -122.5395, model: 'MA049' },
  { id: 'fort-point', name: 'Fort Point', lat: 37.8112, lon: -122.4775, model: 'SF070' },
  { id: 'ocean-beach', name: 'Ocean Beach', lat: 37.7335, lon: -122.5068, model: 'SF027' },
  { id: 'linda-mar', name: 'Linda Mar', lat: 37.5975, lon: -122.5035, model: 'SM381' },
  { id: 'montara', name: 'Montara', lat: 37.5465, lon: -122.5165, model: 'SM338' },
];
