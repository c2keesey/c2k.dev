import { fromLatLon } from './frame';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  /** Water has its name in italics */
  water?: boolean;
  /** Land, but the name does not fit on it */
  offshore?: boolean;
  anchor?: 'start' | 'middle' | 'end';
}

/** Printed where there is room */
export const PLACES: Place[] = [
  { name: 'Farallon Islands', lat: 37.699, lon: -122.985, offshore: true, anchor: 'start' },
  { name: 'Drakes Bay', lat: 37.965, lon: -122.84, water: true },
  { name: 'Fourfathom Bank', lat: 37.822, lon: -122.6, water: true },
  { name: 'San Francisco Bar', lat: 37.742, lon: -122.612, water: true },
  { name: 'Golden Gate', lat: 37.805, lon: -122.502, water: true },
  { name: 'Mavericks', lat: 37.4915, lon: -122.512, water: true, anchor: 'start' },
  { name: 'Alcatraz', lat: 37.8225, lon: -122.419, anchor: 'start', offshore: true },
  { name: 'Angel Island', lat: 37.861, lon: -122.431, offshore: true },
  { name: 'Treasure Island', lat: 37.836, lon: -122.371, offshore: true },
  { name: 'Mount Tamalpais', lat: 37.923, lon: -122.596 },
  { name: 'Richmond', lat: 37.94, lon: -122.335 },
  { name: 'Berkeley', lat: 37.865, lon: -122.273, anchor: 'end' },
  { name: 'Oakland', lat: 37.807, lon: -122.262 },
  { name: 'Daly City', lat: 37.688, lon: -122.467 },
  { name: 'San Mateo', lat: 37.553, lon: -122.325 },
  { name: 'Half Moon Bay', lat: 37.4925, lon: -122.44, anchor: 'start' },
];

/**
 * Home, in the Outer Sunset, and the company, in the Mission. Kept rough on purpose: this
 * page and its repo are public, so no address goes in either.
 */
export const HOME = fromLatLon(37.75, -122.5);
export const OFFICE = fromLatLon(37.76, -122.42);
/** UC Berkeley */
export const CAMPUS = fromLatLon(37.87, -122.26);
