import { testSchema, type Group, type PracticeTest, type Question } from './model'

type Prompt = [prompt: string, keys: string | string[], paragraph?: string, explanation?: string]

function group(id: string, type: Group['type'], first: number, instructions: string, prompts: Prompt[], extras: Partial<Group> = {}): Group {
  return {
    id, type, instructions, ...extras,
    questions: prompts.map(([prompt, keys, paragraph, explanation], index): Question => ({
      id: `q${first + index}`, number: first + index, prompt,
      keys: typeof keys === 'string' ? [keys] : keys, paragraph, explanation,
      ...(type.includes('Completion') ? { maxWords: 2 } : {}),
    })),
  }
}

const paragraphs = (entries: string[]) => entries.map((text, index) => ({ id: String.fromCharCode(65 + index), text }))
const reading: PracticeTest = {
  id: 'original-reading-01', title: 'Academic Reading Set 01', skill: 'Reading', track: 'Academic',
  source: 'Original Endurance practice', minutes: 60, full: true,
  parts: [
    {
      id: 'urban-trees', title: 'The city under the trees',
      paragraphs: paragraphs([
        'On a hot afternoon a pedestrian can turn from a street lined with brick warehouses onto an avenue of mature trees and feel an immediate change. The thermometer at the corner, however, may show only a small difference in air temperature. What has changed more dramatically is the radiant heat reaching the body. By intercepting sunlight, a crown keeps radiation from striking both the walker and the ground. This is one reason why studies of urban shade sometimes report striking differences in pavement temperature alongside modest changes in the surrounding air.',
        'A summer survey in the fictional port of Bellhaven tested this distinction by measuring paired stretches of pavement at noon. The team selected sites on the same street with similar surface materials. Under continuous tree cover, paving stones were consistently cooler than exposed stones. Yet the team avoided claiming that planting any tree would produce the same result. The width of a crown and the position of its shadow at the hour of measurement both affected the size of the difference. A narrow tree at the northern end of a pavement may provide little shade to the people actually using it.',
        'Shade is only one mechanism. Trees draw water from the soil and release it through their leaves, a process called transpiration. As the water evaporates, it absorbs energy from the surrounding environment. This effect can weaken during drought, when some trees close the pores in their leaves to conserve moisture. A trial garden on the edge of the city recorded much lower water loss from trees in dry soil. Although several trees still cast useful shade, the trial suggested that estimates based on well-watered trees can overstate cooling during a heatwave.',
        'A street tree also needs room below ground. Engineers in Bellhaven found that compacted ground limited root growth in several planting pits. They tried installing load-bearing underground cells that hold loose soil without letting the pavement above collapse. The cells increased the initial cost, but the report argued that the extra cost should be compared with the expense of replacing trees that die early. The study did not calculate the price of maintaining the cells over a full tree lifespan.',
        'Planning shade can expose a gap between a neighbourhood average and an individual journey. A district with high canopy cover can still leave its busiest bus stops in direct sun. Bellhaven therefore mapped routes between housing, schools, clinics and transit stops. Instead of distributing new trees evenly, the planners sought to fill the longest gaps in shade on those routes. For places where new trees would take years to mature, temporary canopies offered an earlier benefit. The maps were intended to guide decisions, and the planners proposed revisiting the data after residents had used the new routes.',
      ]),
      groups: [
        group('urban-tf', 'True / False / Not Given', 1, 'Decide whether each statement agrees with the information in the passage.', [
          ['A pedestrian may experience much less radiant heat even when the air temperature changes only slightly.', 'True', 'A', 'Paragraph A distinguishes radiant heat from air temperature.'],
          ['The Bellhaven team compared pavements made from substantially different materials.', 'False', 'B', 'The paired sites had similar surface materials.'],
          ['The Bellhaven survey repeated every measurement after sunset.', 'Not Given', 'B', 'The survey describes noon measurements and does not say whether it measured after sunset.'],
          ['During drought, some trees conserve moisture by closing pores in their leaves.', 'True', 'C'],
          ['The underground cells reduced the initial cost of planting.', 'False', 'D'],
          ['High canopy cover guarantees shade at busy transit stops.', 'False', 'E'],
          ['Bellhaven required schools to install temporary canopies.', 'Not Given', 'E'],
        ]),
        group('urban-completion', 'Sentence Completion', 8, 'Complete each sentence. Use no more than two words from the passage.', [
          ['The amount of radiation reaching a walker is described in terms of ___ heat.', 'radiant', 'A'],
          ['The team considered the position of a tree’s ___ when interpreting the measurements.', 'shadow', 'B'],
          ['Water leaving a tree through its leaves is part of a process called ___.', 'transpiration', 'C'],
          ['Several planting pits had ___ that restricted root growth.', 'compacted ground', 'D'],
          ['The underground cells held ___ beneath the pavement.', 'loose soil', 'D'],
          ['While trees grew, ___ could provide shade sooner.', 'temporary canopies', 'E'],
        ]),
      ],
    },
    {
      id: 'harbor-clocks', title: 'How harbours kept time',
      paragraphs: paragraphs([
        'Before reliable personal clocks became common, an official public signal could make the difference between a port operating as a coordinated system and a collection of workshops following their own schedules. At West Dock, recorded in the memoirs of a surveyor working in the 1850s, a shot from a shore battery marked midday. The sound carried well across open water but was less useful to workers near the machinery sheds. Clockmakers were interested primarily in the regularity of the signal, while dock labourers cared just as much about whether it could be heard.',
        'A separate device, the time ball, gave ships a visual reference. At a scheduled hour an operator released a conspicuous ball from the top of a tall mast. Captains watching from the harbour could check their marine chronometers against the drop. The method depended on a clear line of sight. Fog and the placement of newer buildings sometimes made a theoretically precise signal practically inaccessible. At a station across the bay, complaints eventually led to the mast being moved to a higher ridge.',
        'Electrical communication later made it possible to distribute time from a single observatory to stations at considerable distances. A pulse could trigger a release remotely. The method reduced some inconsistencies among stations, but it introduced new tasks: wires had to be inspected, and staff still had to verify that the signal actually caused the visible device to move. On one recorded occasion a faulty release mechanism kept the ball suspended long after the electrical pulse had arrived.',
        'A historian studying the system made an inventory of complaints rather than relying solely on maintenance reports. Repairs appeared in the official records, but informal workarounds rarely did. Taken together, letters from shipping agents and workshop accounts show that people often checked one signal against another. If a ball failed to fall, a crew might compare its clock with those aboard nearby vessels. These imperfect comparisons could be sufficient when the alternative was relying on a clock known to be drifting.',
        'The eventual spread of radio time signals removed many obstacles associated with sound and sight. Yet the heritage team that restored the West Dock time ball decided to exhibit the maintenance notebook alongside the mechanism. The exhibit demonstrates how a seemingly simple public service relied on many decisions made by people out of sight. Visitors are invited to follow a day’s entries and decide whether they would have trusted the signal enough to adjust a watch.',
      ]),
      groups: [
        group('harbor-headings', 'Matching Headings', 14, 'Choose the heading that best captures the main idea of each paragraph.', [
          ['Paragraph A', 'A public signal and its different audiences', 'A'],
          ['Paragraph B', 'Precision depends on a clear view', 'B'],
          ['Paragraph C', 'New infrastructure creates new maintenance duties', 'C'],
          ['Paragraph D', 'Unofficial ways of checking a signal', 'D'],
          ['Paragraph E', 'A restoration makes hidden labour visible', 'E'],
        ], { options: ['A public signal and its different audiences', 'Precision depends on a clear view', 'New infrastructure creates new maintenance duties', 'Unofficial ways of checking a signal', 'A restoration makes hidden labour visible', 'The rising price of marine chronometers', 'A debate over the naming of stations'] }),
        group('harbor-info', 'Matching Information', 19, 'Choose the paragraph that contains each detail. You may use a letter more than once.', [
          ['A relocation following complaints', 'B', 'B'],
          ['A mechanical fault despite successful transmission', 'C', 'C'],
          ['An invitation for visitors to make a judgement', 'E', 'E'],
          ['The impact of nearby machinery on one group of listeners', 'A', 'A'],
        ], { options: ['A', 'B', 'C', 'D', 'E'] }),
        group('harbor-completion', 'Note Completion', 23, 'Complete the notes. Use no more than two words from the passage.', [
          ['Reference book used in the exhibition: the ___.', 'maintenance notebook', 'E'],
          ['For some captains, the time ball was a reference for checking their ___.', 'marine chronometers', 'B'],
          ['The historian found evidence in letters written by ___.', 'shipping agents', 'D'],
          ['From a central observatory, a ___ could operate the release remotely.', 'pulse', 'C'],
        ]),
      ],
    },
    {
      id: 'seed-library', title: 'A library of living seeds',
      paragraphs: paragraphs([
        'At the community seed library in North Fen, a reader can leave with a packet of beans as easily as with a cookbook. There is no fine for failing to return seed. Organisers found that a stricter rule discouraged first-time gardeners, who were uncertain whether they could grow a crop and collect viable seed. Instead, gardeners are asked to record how the plants performed and to return a small quantity of seed when possible. These observations are filed beside the catalogue entry for the variety.',
        'A packet label does not always correspond neatly to a stable genetic identity. Seeds saved from a plant can be affected by pollen from nearby varieties of the same species. When gardeners in a trial saved seed from two kinds of squash growing side by side, some plants raised from those seeds the next year had unexpected traits. The library recommends that growers who want to preserve predictable traits either separate compatible varieties or control pollination. It does not regard accidental crossing as a failure when a gardener is deliberately experimenting.',
        'Another challenge is comparing results gathered by volunteers. A note that a pea matured early may be accurate for one plot but difficult to interpret for another. Planting date, irrigation, and exposure can all influence the observation. The organisers now ask gardeners to grow a reference variety alongside the experimental one when space allows. The reference is not expected to perform the same in every garden. Its purpose is to help readers judge whether an unfamiliar variety did relatively well under the same conditions.',
        'A national seed bank has a different job. Collections stored in carefully controlled facilities provide a long-term record and can preserve material that is rarely grown. The local library, by contrast, depends on people regularly taking seeds out of storage. A variety can only become familiar to gardeners through use. The two systems can complement each other: a local group might benefit from access to material conserved nationally, while detailed gardening notes can help researchers choose varieties for later study.',
        'One of the founders argues that success should be judged partly by the quality of the questions gardeners start asking. A grower who can explain why a shaded bed produced a different result from a sunny bed has learned something even when the harvest disappointed. Still, the founder acknowledges that good records alone do not guarantee the survival of a variety. Unless more than one grower is willing to keep planting it, an unusually poor season can leave the local library without seed to distribute.',
      ]),
      groups: [
        group('seed-yn', 'Yes / No / Not Given', 27, 'Decide whether each statement agrees with the views expressed in the passage.', [
          ['A strict return policy made beginners less likely to take seeds.', 'Yes', 'A'],
          ['Crossing is always a failure for the local library.', 'No', 'B'],
          ['The organisers chose peas as the reference crop because they required the least water.', 'Not Given', 'C'],
          ['National storage and local seed libraries can benefit one another.', 'Yes', 'D'],
          ['Good record-keeping is enough by itself to ensure a variety survives locally.', 'No', 'E'],
        ]),
        group('seed-match', 'Matching Features', 32, 'Match each description with the person or group it refers to. You may reuse an option.', [
          ['Suggest using a comparison plant when there is sufficient room.', 'Library organisers', 'C'],
          ['May use growing records to identify plants worth investigating.', 'Researchers', 'D'],
          ['Values the questions gardeners learn to ask.', 'Library founder', 'E'],
          ['Were unsure whether they could produce seed suitable for planting.', 'First-time gardeners', 'A'],
        ], { options: ['Library organisers', 'Researchers', 'Library founder', 'First-time gardeners'] }),
        group('seed-summary', 'Summary Completion', 36, 'Complete the summary. Use no more than two words from the passage.', [
          ['Gardeners file observations beside the ___ for the seed variety.', 'catalogue entry', 'A'],
          ['The squash grown the following year displayed some ___.', 'unexpected traits', 'B'],
          ['Growers may decide to control ___ to keep varietal traits predictable.', 'pollination', 'B'],
          ['Volunteers may plant a ___ alongside a variety being tested.', 'reference variety', 'C'],
          ['A national seed bank aims to provide a ___.', 'long-term record', 'D'],
        ]),
      ],
    },
  ],
}

const listeningTranscript = [
  { start: 0, end: 13.51, text: 'Welcome to the Riverside Repair Cafe. The cafe meets on the second Saturday of each month. In January we are holding the session in the old station building, not the library hall.' },
  { start: 14.51, end: 26.97, text: 'If you are bringing something to fix, please arrive before eleven thirty. That is when our bookings close. People who have booked online can give their name at the front desk.' },
  { start: 27.97, end: 42.96, text: 'Our volunteers can look at small appliances and clothing. This month we cannot take bicycles. The room usually used for that work is being painted. Please bring a spare bulb if you need help with a lamp.' },
  { start: 43.96, end: 58.61, text: 'We do not charge for repairs, but if you would like to make a donation, there is a box by the exit. Tea and coffee are served in the waiting area. Please stay with your item until the volunteer has finished.' },
]

const listeningQuestions = group('repair-notes', 'Note Completion', 1, 'Listen to the announcement. Write no more than two words and/or a number for each answer.', [
  ['The regular meeting is on the second ___ of each month.', 'Saturday'],
  ['January venue: the old ___ building.', 'station'],
  ['Final arrival time: ___.', ['11:30', '11.30', 'eleven thirty']],
  ['Repairs unavailable this month: ___.', 'bicycles'],
  ['For a lamp repair, visitors should bring a ___.', 'spare bulb'],
  ['Donation box location: by the ___.', 'exit'],
])
listeningQuestions.questions.forEach((q, index) => {
  const segment = listeningTranscript[[0, 0, 1, 2, 2, 3][index]]
  q.segment = segment
  q.evidence = segment.text
})

const listening: PracticeTest = {
  id: 'original-listening-01', title: 'Riverside Repair Café', skill: 'Listening', track: 'Academic',
  source: 'Original Endurance practice · synthesized narration', minutes: 3, full: false, audio: 'repair-cafe.mp3',
  parts: [{
    id: 'repair-cafe', title: 'A community announcement', paragraphs: [],
    transcript: listeningTranscript, groups: [listeningQuestions],
  }],
}

export const originalTests = [reading, listening].map(test => testSchema.parse(test))
