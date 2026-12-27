import { fromLatLon } from './frame';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  water?: boolean;
  anchor?: 'start' | 'middle' | 'end';
}

/** Printed where there is room */
export const PLACES: Place[] = [
  { name: 'Farallon Islands', lat: 37.672, lon: -123.0, water: true },
  { name: 'Fourfathom Bank', lat: 37.822, lon: -122.6, water: true },
  { name: 'San Francisco Bar', lat: 37.742, lon: -122.605, water: true },
  { name: 'Golden Gate', lat: 37.8135, lon: -122.497, water: true },
  { name: 'Point Reyes', lat: 38.02, lon: -122.96 },
  { name: 'Bolinas', lat: 37.918, lon: -122.69, anchor: 'start' },
  { name: 'Marin Headlands', lat: 37.842, lon: -122.53, anchor: 'start' },
  { name: 'Ocean Beach', lat: 37.728, lon: -122.501, anchor: 'start' },
  { name: 'Pacifica', lat: 37.61, lon: -122.488, anchor: 'start' },
  { name: 'Montara', lat: 37.54, lon: -122.505, anchor: 'start' },
  { name: 'Mavericks', lat: 37.492, lon: -122.512, water: true, anchor: 'end' },
];

export const BUOY = fromLatLon(37.788, -122.634);

/**
 * Home and the company. Each is the middle of its neighborhood, the Outer Sunset and the
 * Mission, and never an address: this page and its repo are public.
 */
export const HOME = fromLatLon(37.7555, -122.4985);
export const OFFICE = fromLatLon(37.76, -122.415);
