// TEMPORARY: reference data for trying out the Milestone & Delay panel.
// Remove this file and the "Load sample schedule" button in MilestonesPanel.jsx
// (search for loadSample) once real schedules are entered.
//
// Schedule-H (Clauses 10.1.4 and 19.3) - Contract Price Weightages for
// "Development of Temporary Ramp at Galathea Bay in Great Nicobar Island".
// Item = milestone (weightage in % of the contract price); Stage for Payment =
// sub-milestone (its own % weightage of the contract price).
// The dates are illustrative samples.

import { BLANK_DATES, newId } from './milestoneModel'

const SCHEDULE_H = [
  {
    name: 'Earthwork, Geotextile, Core Layer, Side Berms, Armour Layer and 25–40 mm Stone Metal',
    weightage: 76.55,
    stages: [
      {
        name: 'Earthwork excavation for levelling the existing seabed and making up the differential levels to the required formation level, including removal of unsuitable material, trimming, dressing and levelling, wherever required, including the additional 40 m head portion.',
        weightage: 0.35,
        targetStart: '2026-04-01', targetEnd: '2026-05-15',
        actualStart: '2026-04-06', actualEnd: '2026-05-20',
      },
      {
        name: 'Providing and laying geotextile fabric, including preparation of bed, cutting, overlapping, anchoring and fixing and additional 40 m head portion, including formation of the required profile.',
        weightage: 0.2,
        targetStart: '2026-05-10', targetEnd: '2026-06-15',
        actualStart: '2026-05-18', actualEnd: '2026-06-12',
      },
      {
        name: 'Quarrying, collection, transportation and placement of stone boulders for formation of core layer and additional 40 m head portion, including formation of the required profile.',
        weightage: 36,
        targetStart: '2026-06-01', targetEnd: '2026-10-31',
        actualStart: '2026-06-10', actualEnd: '',
      },
      {
        name: 'Formation of side berms on both sides of the structure for the specified length, including placement of stone boulders, dressing and profiling and additional 40 m head portion, including formation of the required profile.',
        weightage: 5,
        targetStart: '2026-09-01', targetEnd: '2026-11-30',
        actualStart: '2026-09-20', actualEnd: '',
      },
      {
        name: 'Quarrying, collection, breaking, dressing, placing and transportation of armour stones and additional 40 m head portion, including formation of the required armour profile at Galathea Bay.',
        weightage: 33,
        targetStart: '2026-11-01', targetEnd: '2027-03-31',
        actualStart: '', actualEnd: '',
      },
      {
        name: 'Quarrying, collection, breaking, dressing, transportation, spreading and levelling of 25–40 mm stone metal over the armour layer.',
        weightage: 2,
        targetStart: '2027-03-01', targetEnd: '2027-04-30',
        actualStart: '', actualEnd: '',
      },
    ],
  },
  {
    name: 'Providing, Making and Placing Flexible Gabion Boxes, filling gabion boxes with HBG stones of minimum 1.0 tonne weight, tying and closing the boxes. Transportation and placing of filled gabion boxes along the specified 12 m head portion, including filling gaps with 0.5–1.0 tonne stones.',
    weightage: 3.25,
    stages: [
      {
        name: 'Providing and making polypropylene rope gabion boxes of specified dimensions and mesh size.',
        weightage: 3.25,
        targetStart: '2026-10-01', targetEnd: '2026-12-15',
        actualStart: '2026-10-15', actualEnd: '',
      },
    ],
  },
  {
    name: 'RCC Works (M40 Grade), Including Reinforcement Steel',
    weightage: 20,
    stages: [
      {
        name: 'Supply, transportation, cutting, bending, fabrication and fixing of reinforcement steel as per approved drawings.',
        weightage: 11,
        targetStart: '2027-01-01', targetEnd: '2027-04-30',
        actualStart: '', actualEnd: '',
      },
      {
        name: 'Providing and placing M40 grade RCC, including centering, shuttering, mixing, conveying, placing, compaction, finishing and curing.',
        weightage: 9,
        targetStart: '2027-02-01', targetEnd: '2027-06-30',
        actualStart: '', actualEnd: '',
      },
    ],
  },
  {
    name: 'Stainless Steel Hand Rail',
    weightage: 0.2,
    stages: [
      {
        name: 'Fixing Stainless Steel (Grade 316L) railing/handrail made of hollow circular tubes',
        weightage: 0.2,
        targetStart: '2027-06-01', targetEnd: '2027-07-31',
        actualStart: '', actualEnd: '',
      },
    ],
  },
]

// A fresh copy of the sample, with new ids; milestones take their dates from their stages
export const sampleSchedule = () =>
  SCHEDULE_H.map(({ stages, ...m }) => ({
    ...m,
    ...BLANK_DATES,
    id: newId('m'),
    stages: stages.map((st) => ({ ...st, id: newId('s') })),
  }))
