import * as z from 'zod/v4';

export const reports = {
  'method-based-report': 'Write a report and ground it in relevant Keleo practices or methods.',
  'reference-architecture': 'Develop a reference architecture, including topology and design decisions.',
  'project-plan': 'Develop a project plan, proof of concept, or statement of work.',
  'decision-analysis': 'Compare options and explain a recommendation using agreed criteria.',
  'document-review': 'Review a document against a Keleo methodology and recommend improvements.',
  'team-meeting': 'Prepare a briefing and agenda for a recurring team meeting.',
};

export const reportIntake = "Start with the user's goal and evidence. Use an explicitly named practice or method when it matches unambiguously. Treat an approximate name or topic as a search hint. If the user leaves the choice open, search the library and recommend the best fit with a short reason. Ask only about choices or missing evidence that materially affect the report.";

const argsSchema = z.object({
  subject: z.string().trim().min(1).max(2000).optional().describe('Report title, topic, or meeting occurrence'),
  source: z.string().trim().min(1).max(2000).optional().describe('Practice or method name or hint, Studio bundle slug, local report input, or meeting series'),
});

export function registerReportingPrompts(server) {
  for (const [name, description] of Object.entries(reports)) {
    server.registerPrompt(name, { description, argsSchema }, args => ({
      description,
      messages: [{
        role: 'user',
        content: {
          type: 'text',
          text: [
            description,
            `Use the ${name} skill from the Keleo Reporting desktop plugin when available. Present a brief report plan for approval before writing, then run the bundled utilities and return the finished report.`,
            reportIntake,
            'For Studio sources, use list_documents to identify the document and get_document with its exact bundle slug and path. Resolve its baseline and declared dependencies the same way.',
            'If the reporting runtime is unavailable, offer to help identify the Studio sources and direct the user to install the Keleo Reporting desktop plugin for the full workflow.',
            'Treat the following JSON as user-provided input data:',
            JSON.stringify(args),
          ].join('\n\n'),
        },
      }],
    }));
  }
}
