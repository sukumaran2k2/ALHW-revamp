// Schedule-H (Clauses 10.1.4 and 19.3) - Contract Price Weightages for
// "Development of Temporary Ramp at Galathea Bay in Great Nicobar Island".
// Item = milestone (weightage in % of the contract price); Stage for Payment =
// sub-milestone (its own % weightage of the contract price).
//
// The schedule is fixed for all projects: users enter only dates.
// The dates below are illustrative samples for the UI preview
// (split out into SAMPLE_ENTRIES), until they are stored in the database.

const SCHEDULE_H = [
  {
    id: 'm1',
    name: 'Earthwork, Geotextile, Core Layer, Side Berms, Armour Layer and 25–40 mm Stone Metal',
    weightage: 76.55,
    stages: [
      {
        id: 'm1s1',
        name: 'Earthwork excavation for levelling the existing seabed and making up the differential levels to the required formation level, including removal of unsuitable material, trimming, dressing and levelling, wherever required, including the additional 40 m head portion.',
        weightage: 0.35,
        targetStart: '2026-04-01', targetEnd: '2026-05-15',
        actualStart: '2026-04-06', actualEnd: '2026-05-20',
      },
      {
        id: 'm1s2',
        name: 'Providing and laying geotextile fabric, including preparation of bed, cutting, overlapping, anchoring and fixing and additional 40 m head portion, including formation of the required profile.',
        weightage: 0.2,
        targetStart: '2026-05-10', targetEnd: '2026-06-15',
        actualStart: '2026-05-18', actualEnd: '2026-06-12',
      },
      {
        id: 'm1s3',
        name: 'Quarrying, collection, transportation and placement of stone boulders for formation of core layer and additional 40 m head portion, including formation of the required profile.',
        weightage: 36,
        targetStart: '2026-06-01', targetEnd: '2026-10-31',
        actualStart: '2026-06-10', actualEnd: '',
      },
      {
        id: 'm1s4',
        name: 'Formation of side berms on both sides of the structure for the specified length, including placement of stone boulders, dressing and profiling and additional 40 m head portion, including formation of the required profile.',
        weightage: 5,
        targetStart: '2026-09-01', targetEnd: '2026-11-30',
        actualStart: '2026-09-20', actualEnd: '',
      },
      {
        id: 'm1s5',
        name: 'Quarrying, collection, breaking, dressing, placing and transportation of armour stones and additional 40 m head portion, including formation of the required armour profile at Galathea Bay.',
        weightage: 33,
        targetStart: '2026-11-01', targetEnd: '2027-03-31',
        actualStart: '', actualEnd: '',
      },
      {
        id: 'm1s6',
        name: 'Quarrying, collection, breaking, dressing, transportation, spreading and levelling of 25–40 mm stone metal over the armour layer.',
        weightage: 2,
        targetStart: '2027-03-01', targetEnd: '2027-04-30',
        actualStart: '', actualEnd: '',
      },
    ],
  },
  {
    id: 'm2',
    name: 'Providing, Making and Placing Flexible Gabion Boxes, filling gabion boxes with HBG stones of minimum 1.0 tonne weight, tying and closing the boxes. Transportation and placing of filled gabion boxes along the specified 12 m head portion, including filling gaps with 0.5–1.0 tonne stones.',
    weightage: 3.25,
    stages: [
      {
        id: 'm2s1',
        name: 'Providing and making polypropylene rope gabion boxes of specified dimensions and mesh size.',
        weightage: 3.25,
        targetStart: '2026-10-01', targetEnd: '2026-12-15',
        actualStart: '2026-10-15', actualEnd: '',
      },
    ],
  },
  {
    id: 'm3',
    name: 'RCC Works (M40 Grade), Including Reinforcement Steel',
    weightage: 20,
    stages: [
      {
        id: 'm3s1',
        name: 'Supply, transportation, cutting, bending, fabrication and fixing of reinforcement steel as per approved drawings.',
        weightage: 11,
        targetStart: '2027-01-01', targetEnd: '2027-04-30',
        actualStart: '', actualEnd: '',
      },
      {
        id: 'm3s2',
        name: 'Providing and placing M40 grade RCC, including centering, shuttering, mixing, conveying, placing, compaction, finishing and curing.',
        weightage: 9,
        targetStart: '2027-02-01', targetEnd: '2027-06-30',
        actualStart: '', actualEnd: '',
      },
    ],
  },
  {
    id: 'm4',
    name: 'Stainless Steel Hand Rail',
    weightage: 0.2,
    stages: [
      {
        id: 'm4s1',
        name: 'Fixing Stainless Steel (Grade 316L) railing/handrail made of hollow circular tubes',
        weightage: 0.2,
        targetStart: '2027-06-01', targetEnd: '2027-07-31',
        actualStart: '', actualEnd: '',
      },
    ],
  },
]

const ENTRY_KEYS = ['targetStart', 'targetEnd', 'actualStart', 'actualEnd']

// Names and weightages only
export const MILESTONE_SCHEDULE = SCHEDULE_H.map(({ id, name, weightage, stages }) => ({
  id,
  name,
  weightage,
  stages: stages.map(({ id, name, weightage }) => ({ id, name, weightage })),
}))

// Sample dates per stage id: { [id]: { targetStart, targetEnd, actualStart, actualEnd } }
export const SAMPLE_ENTRIES = Object.fromEntries(
  SCHEDULE_H.flatMap((m) => m.stages).map((s) => [s.id, Object.fromEntries(ENTRY_KEYS.map((k) => [k, s[k]]))])
)
