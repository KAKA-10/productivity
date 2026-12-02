export type ClientOshChoice = 'yes' | 'partly' | 'no' | 'not_applicable';
export type ClientOshFieldKind = 'text' | 'email' | 'tel' | 'number' | 'date' | 'textarea' | 'choice';
export type ClientOshField = {
  key: string;
  label: string;
  kind: ClientOshFieldKind;
  required?: boolean;
  options?: readonly { value: ClientOshChoice; label: string }[];
};
export type ClientOshSection = {
  id: string;
  title: string;
  description: string;
  fields: readonly ClientOshField[];
};
export type ClientOshTab = {
  id: string;
  title: string;
  sectionIds: readonly string[];
};
export type ClientOshSectionResponse = { fields: Record<string, string>; notes: string };
export type ClientOshResponses = Record<string, ClientOshSectionResponse>;

const CHOICES = [
  { value: 'yes', label: 'In place' },
  { value: 'partly', label: 'Needs improvement' },
  { value: 'no', label: 'Not in place' },
  { value: 'not_applicable', label: 'Not applicable' },
] as const;

const profileField = (key: string, label: string, kind: ClientOshFieldKind = 'text', required = true): ClientOshField => ({
  key, label, kind, required,
});
const checkField = (key: string, label: string): ClientOshField => ({
  key, label, kind: 'choice', required: true, options: CHOICES,
});

export const CLIENT_OSH_SECTIONS: readonly ClientOshSection[] = [
  {
    id: 'workplace-profile',
    title: 'Workplace profile',
    description: 'Identify the workplace and the people responsible for this assessment.',
    fields: [
      profileField('workplaceName', 'Registered workplace name'),
      profileField('registrationNumber', 'Workplace registration number'),
      profileField('industry', 'Main business activity'),
      profileField('county', 'County'),
      profileField('siteAddress', 'Site address or location'),
      profileField('contactName', 'Workplace contact person'),
      profileField('contactEmail', 'Contact email', 'email'),
      profileField('contactPhone', 'Contact phone', 'tel'),
      profileField('auditDate', 'Date of assessment', 'date'),
    ],
  },
  {
    id: 'workforce',
    title: 'Workforce and work arrangements',
    description: 'Record workforce numbers and the main patterns of work at this site.',
    fields: [
      profileField('totalWorkers', 'Total workers', 'number'),
      profileField('maleWorkers', 'Male workers', 'number'),
      profileField('femaleWorkers', 'Female workers', 'number'),
      profileField('contractWorkers', 'Contract and temporary workers', 'number', false),
      profileField('internWorkers', 'Apprentices and interns', 'number', false),
      profileField('workersWithDisabilities', 'Workers requiring workplace adjustments', 'number', false),
      profileField('shiftWork', 'Describe shift patterns and working hours', 'textarea', false),
    ],
  },
  {
    id: 'leadership-and-participation',
    title: 'Leadership and worker participation',
    description: 'Review how safety responsibilities, consultation and follow-up are organised.',
    fields: [
      checkField('policy', 'Is a current workplace safety policy communicated to workers?'),
      checkField('responsiblePerson', 'Is a person assigned to coordinate workplace safety?'),
      checkField('workerConsultation', 'Can workers raise safety concerns and take part in decisions?'),
      checkField('committee', 'Does the workplace hold regular safety committee discussions?'),
      checkField('inspectionSchedule', 'Are workplace inspections planned and their outcomes recorded?'),
      checkField('correctiveActionTracking', 'Are identified actions assigned and followed through?'),
    ],
  },
  {
    id: 'risk-and-workplace-controls',
    title: 'Risk management and workplace controls',
    description: 'Check how workplace hazards are identified and controlled in day-to-day operations.',
    fields: [
      checkField('riskAssessment', 'Are significant work activities assessed for health and safety risks?'),
      checkField('machineSafety', 'Are machines and tools maintained and used with suitable safeguards?'),
      checkField('electricalSafety', 'Are electrical installations and equipment checked and kept in safe condition?'),
      checkField('chemicalSafety', 'Are hazardous products labelled, stored and handled with suitable precautions?'),
      checkField('ppe', 'Is appropriate protective equipment available and used where needed?'),
      checkField('manualHandling', 'Are lifting and repetitive tasks managed to reduce strain?'),
      checkField('workplaceConditions', 'Are access routes, lighting, ventilation and housekeeping adequately maintained?'),
      checkField('contractorSafety', 'Are contractors briefed on site risks and applicable safety arrangements?'),
    ],
  },
  {
    id: 'health-and-welfare',
    title: 'Health, first aid and welfare',
    description: 'Review arrangements that support worker health and basic welfare at the site.',
    fields: [
      checkField('firstAid', 'Are suitable first-aid supplies and trained responders available?'),
      checkField('sanitation', 'Are toilets, handwashing and drinking-water facilities maintained?'),
      checkField('restFacilities', 'Can workers access suitable rest and changing facilities?'),
      checkField('healthSurveillance', 'Are occupational health risks monitored where the work requires it?'),
      checkField('incidentRecords', 'Are work-related injuries, illnesses and near misses recorded?'),
      checkField('returnToWork', 'Are appropriate arrangements made when a worker returns after injury or illness?'),
    ],
  },
  {
    id: 'emergency-readiness',
    title: 'Emergency readiness and learning',
    description: 'Check how the workplace prepares for emergencies and learns from incidents.',
    fields: [
      checkField('emergencyPlan', 'Are emergency responsibilities and response steps documented?'),
      checkField('evacuationRoutes', 'Are evacuation routes identified, kept clear and communicated?'),
      checkField('alarmAndEquipment', 'Are warning systems and emergency equipment checked regularly?'),
      checkField('drills', 'Do workers practise emergency procedures at suitable intervals?'),
      checkField('training', 'Do workers receive safety instruction relevant to their tasks?'),
      checkField('incidentInvestigation', 'Are incidents reviewed and lessons shared with workers?'),
    ],
  },
  {
    id: 'assessment-summary',
    title: 'Assessment summary and actions',
    description: 'Summarise the most important improvements and how they will be completed.',
    fields: [
      profileField('assessedBy', 'Person completing this assessment'),
      profileField('priorityAction', 'Most urgent improvement to address'),
      profileField('actionOwner', 'Person responsible for the priority action'),
      profileField('targetDate', 'Target completion date', 'date'),
      profileField('additionalNotes', 'Additional observations or planned actions', 'textarea', false),
    ],
  },
];

export const CLIENT_OSH_TABS: readonly ClientOshTab[] = [
  { id: 'basic-details', title: 'Basic details', sectionIds: ['workplace-profile', 'workforce'] },
  {
    id: 'safety-policies',
    title: 'Safety and health policies',
    sectionIds: ['leadership-and-participation', 'risk-and-workplace-controls', 'emergency-readiness'],
  },
  {
    id: 'safety-health-welfare',
    title: 'Safety, health and welfare conditions',
    sectionIds: ['health-and-welfare', 'assessment-summary'],
  },
];

const sectionById = new Map(CLIENT_OSH_SECTIONS.map((section) => [section.id, section]));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createClientOshResponses(): ClientOshResponses {
  return Object.fromEntries(CLIENT_OSH_SECTIONS.map((section) => [
    section.id,
    { fields: Object.fromEntries(section.fields.map((field) => [field.key, ''])), notes: '' },
  ]));
}

export function validateClientOshResponses(input: unknown): { responses: ClientOshResponses | null; errors: string[] } {
  if (!isRecord(input)) return { responses: null, errors: ['Audit responses must be an object.'] };
  const errors: string[] = [];
  for (const sectionId of Object.keys(input)) {
    if (!sectionById.has(sectionId)) errors.push('Audit responses contain an unknown section.');
  }

  const responses = createClientOshResponses();
  for (const section of CLIENT_OSH_SECTIONS) {
    const rawSection = input[section.id];
    if (rawSection === undefined) continue;
    if (!isRecord(rawSection) || !isRecord(rawSection.fields)) {
      errors.push(`${section.title} responses are invalid.`);
      continue;
    }
    const allowedKeys = new Set(section.fields.map((field) => field.key));
    for (const key of Object.keys(rawSection.fields)) {
      if (!allowedKeys.has(key)) errors.push(`${section.title} contains an unknown field.`);
    }
    for (const field of section.fields) {
      const value = rawSection.fields[field.key];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > (field.kind === 'textarea' ? 4000 : 500)) {
        errors.push(`${field.label} has an invalid or overly long value.`);
        continue;
      }
      if (field.kind === 'choice' && value && !field.options?.some((option) => option.value === value)) {
        errors.push(`${field.label} has an invalid selection.`);
        continue;
      }
      if (field.kind === 'number' && value && !/^\d+$/.test(value)) {
        errors.push(`${field.label} must be a whole number.`);
        continue;
      }
      if (field.kind === 'date' && value) {
        const timestamp = Date.parse(`${value}T00:00:00.000Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
          errors.push(`${field.label} must be a valid date.`);
          continue;
        }
      }
      if (field.kind === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        errors.push(`${field.label} must be a valid email address.`);
        continue;
      }
      responses[section.id].fields[field.key] = value;
    }
    const notes = rawSection.notes;
    if (notes !== undefined) {
      if (typeof notes !== 'string' || notes.length > 4000) errors.push(`${section.title} notes are invalid.`);
      else responses[section.id].notes = notes;
    }
  }
  return { responses: errors.length ? null : responses, errors };
}

export function getClientOshProgress(responses: ClientOshResponses) {
  const requiredSections = CLIENT_OSH_SECTIONS.filter((section) => section.fields.some((field) => field.required));
  const completed = requiredSections.filter((section) => isClientOshSectionComplete(section, responses)).length;
  return {
    completed,
    total: requiredSections.length,
    percent: requiredSections.length ? Math.round((completed / requiredSections.length) * 100) : 100,
  };
}

export function isClientOshSectionComplete(section: ClientOshSection, responses: ClientOshResponses) {
  const requiredFields = section.fields.filter((field) => field.required);
  return requiredFields.length > 0 && requiredFields.every((field) => responses[section.id]?.fields[field.key]?.trim());
}
