import { z } from 'zod';

export const sectionTypes = ['About the Event','Event Schedule','Speakers / Guests','Sponsors','Venue Details','FAQs','Contact Information'];
export const fieldTypes = ['short text','long text','email','phone','number','dropdown','radio','checkbox','date','file upload'];
export const choiceTypes = ['dropdown','radio','checkbox'];
export const templates = ['Classic','Spotlight','Editorial'];
export const fonts = ['Modern','Editorial','Classic'];
const text = (max = 200) => z.string().trim().min(1).max(max);
const optional = (max = 3000) => z.string().trim().max(max);
const image = z.string().regex(/^\/media\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/).or(z.literal(''));
export const emailSchema = z.string().trim().email().max(254).transform(value => value.toLowerCase());
export const phoneSchema = z.string().trim().max(25).refine(value => /^[+]?\d[\d ()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g,'')), 'Enter a valid phone number.');
const id = z.uuid();
const time = z.iso.datetime({ offset: true });
const unique = items => new Set(items).size === items.length;
export const signupSchema = z.object({
  name: text(), email: emailSchema, phone: phoneSchema, logo: image, description: text(3000),
  password: z.string().min(10).max(128)
});
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const eventSchema = z.object({
  title: text(), description: text(6000), category: text(100), venue: text(500),
  mode: z.enum(['Offline','Online']), organizer: text(), contact: text(),
  banner: image, logo: image, startsAt: time, endsAt: time, opensAt: time, closesAt: time,
  capacity: z.number().int().min(1).max(1000000),
  page: z.object({
    template: z.enum(templates).default('Classic'),
    heading: optional(200), description: optional(6000), highlights: optional(1500),
    color: z.string().regex(/^#[0-9a-f]{6}$/i), font: z.enum(fonts),
    sections: z.array(z.object({ id, type: z.enum(sectionTypes), title: text(), body: optional(4000), image })).max(24)
  }),
  fields: z.array(z.object({
    id, label: text(100), type: z.enum(fieldTypes), required: z.boolean(),
    options: z.array(text(100)).max(30)
  }).refine(field => choiceTypes.includes(field.type) ? field.options.length > 0 && unique(field.options) : field.options.length === 0, 'Choice fields need unique, nonempty options.')).max(30),
  tickets: z.array(z.object({ id, name: text(100), quantity: z.number().int().min(1).max(1000000) })).min(1).max(20),
}).superRefine((event, context) => {
  for (const [path, condition, message] of [
    ['endsAt', Date.parse(event.endsAt) > Date.parse(event.startsAt), 'Event end must be after its start.'],
    ['closesAt', Date.parse(event.closesAt) > Date.parse(event.opensAt), 'Registration end must be after its start.'],
    ['closesAt', Date.parse(event.closesAt) <= Date.parse(event.endsAt), 'Registration must end by the event end.'],
    ['tickets', unique(event.tickets.map(ticket => ticket.name.toLowerCase())), 'Use distinct ticket names.'],
    ['tickets', unique(event.tickets.map(ticket => ticket.id)), 'Ticket IDs must be unique.'],
    ['fields', event.fields.filter(field => field.type === 'file upload').length <= 3, 'You can request up to three files.'],
    ['fields', unique(event.fields.map(field => field.id)), 'Field IDs must be unique.'],
    ['page', unique(event.page.sections.map(section => section.id)), 'Section IDs must be unique.'],
  ]) if (!condition) context.addIssue({ code: 'custom', path: [path], message });
});
export const registrationSchema = z.object({ email: emailSchema, ticketId: id, answers: z.record(id, z.union([z.string().max(6000), z.number(), z.array(z.string().max(100)).max(30)])) });
export function validateAnswers(fields, answers, files = new Map()) {
  const details = {};
  const snapshots = [];
  for (const field of fields) {
    if (field.type === 'file upload') {
      const file = files.get(field.id);
      if (answers[field.id] !== undefined) details[field.id] = 'Attach a file using the file picker.';
      else if (file) snapshots.push({id:field.id,label:field.label,type:field.type,value:file.name});
      else if (field.required) details[field.id] = 'Attach a file to continue.';
      continue;
    }
    const raw = answers[field.id];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    const empty = value === undefined || value === '' || (Array.isArray(value) && !value.length);
    if (empty) {
      if (field.required) details[field.id] = 'This field is required.';
      continue;
    }
    const schemas = {
      'short text': text(200), 'long text': text(6000), email: emailSchema, phone: phoneSchema,
      number: z.union([z.number(), z.string().regex(/^-?\d+(?:\.\d+)?$/).transform(Number)]).pipe(z.number().min(-1e12).max(1e12)),
      date: z.iso.date(), dropdown: z.enum(field.options), radio: z.enum(field.options),
      checkbox: z.array(z.enum(field.options)).min(1).refine(unique)
    };
    const result = schemas[field.type].safeParse(value);
    if (!result.success) details[field.id] = `Enter a valid answer for ${field.label}.`;
    else snapshots.push({ id: field.id, label: field.label, type: field.type, value: result.data });
  }
  if (Object.keys(answers).some(key => !fields.some(field => field.id === key))) details.form = 'The organizer updated this form. Reload the event page.';
  if ([...files.keys()].some(key => !fields.some(field => field.id === key && field.type === 'file upload'))) details.form = 'The organizer updated this form. Reload the event page.';
  return { details, snapshots };
}
