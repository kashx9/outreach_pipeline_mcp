import { McpServer } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { findLookalikes } from '../stages/ocean.js'
import { findDecisionMakers } from '../stages/prospeo.js'
import { sendEmail } from '../stages/brevo.js'
import { buildEmail } from '../email/template.js'

const server = new McpServer({
    name: 'outreach_pipeline',
    version: '1.0.0',
})

server.registerTool(
    'find-lookalike-companies',
    {
        title: 'Ocean API',
        description: 'Finds lookalike companies by searching the seed domain as reference',
        inputSchema: z.object({
            seedDomain: z.string().describe('The reference domain, e.g. stripe.com'),
            mock: z.boolean().optional().default(false),
            limit: z.number().optional().default(10),
        }),
        outputSchema: z.object({
            companies: z.array(z.object({
                name: z.string(),
                domain: z.string(),
                similarityScore: z.number().optional(),
                size: z.string().optional(),
                country: z.string().optional(),
            }))
        }),
    },
    async ({ seedDomain, mock, limit }) => {
        const companies = await findLookalikes(seedDomain, { mock, limit })
        return {
            structuredContent: { companies },
            content: [{
                type: 'text',
                text: companies.map(c => `${c.name || '(no name)'} — ${c.domain}`).join('\n'),
            }],
        }
    }
)

server.registerTool(
    'find-decision-makers',
    {
        title: 'Prospeo API',
        description: 'Finds C-suite / founder contacts with verified emails for a company domain',
        inputSchema: z.object({
            companyDomain: z.string().describe('Company domain to search, e.g. acme.com'),
            companyName: z.string().optional().describe('Display name of the company'),
            maxPerCompany: z.number().optional().default(3),
            mock: z.boolean().optional().default(false),
        }),
        outputSchema: z.object({
            contacts: z.array(z.object({
                fullName: z.string(),
                firstName: z.string().optional(),
                lastName: z.string().optional(),
                title: z.string().optional(),
                email: z.string(),
                emailVerified: z.boolean(),
                linkedinUrl: z.string().optional(),
                companyDomain: z.string(),
                companyName: z.string().optional(),
            }))
        }),
    },
    async ({ companyDomain, companyName, maxPerCompany, mock }) => {
        const company = { domain: companyDomain, name: companyName ?? companyDomain }
        const contacts = await findDecisionMakers(company, { mock, maxPerCompany })
        return {
            structuredContent: { contacts },
            content: [{
                type: 'text',
                text: contacts.length
                    ? contacts.map(c => `${c.fullName} <${c.email}> — ${c.title ?? 'N/A'}`).join('\n')
                    : 'No verified contacts found.',
            }],
        }
    }
)

server.registerTool(
    'send-outreach-email',
    {
        title: 'Brevo API',
        description: 'Sends a personalized cold-outreach email to a contact via Brevo',
        inputSchema: z.object({
            seedDomain: z.string().describe('Original seed domain, used in the email template'),
            contact: z.object({
                fullName: z.string(),
                firstName: z.string().optional(),
                lastName: z.string().optional(),
                title: z.string().optional(),
                email: z.string(),
                emailVerified: z.boolean().optional(),
                companyDomain: z.string(),
                companyName: z.string().optional(),
            }),
            mock: z.boolean().optional().default(false),
        }),
        outputSchema: z.object({
            status: z.enum(['sent', 'failed']),
            email: z.string(),
            messageId: z.string().optional(),
            error: z.string().optional(),
        }),
    },
    async ({ seedDomain, contact, mock }) => {
        const result = await sendEmail(contact, { mock, seedDomain })
        const output = {
            status: result.status,
            email: contact.email,
            messageId: result.messageId,
            error: result.error,
        }
        return {
            structuredContent: output,
            content: [{
                type: 'text',
                text: result.status === 'sent'
                    ? `Email sent to ${contact.email} (id: ${result.messageId})`
                    : `Failed to send to ${contact.email}: ${result.error}`,
            }],
        }
    }
)

server.registerTool(
  'preview-outreach-email',
  {
    title: 'Preview Outreach Email',
    description: 'Renders the personalized email for a contact WITHOUT sending it. Always call this before send-outreach-email so you can verify the content.',
    inputSchema: z.object({
      seedDomain: z.string(),
      contact: z.object({
        fullName: z.string(),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        title: z.string().optional(),
        email: z.string(),
        companyDomain: z.string(),
        companyName: z.string().optional(),
      }),
    }),
    outputSchema: z.object({
      to: z.string(),
      subject: z.string(),
      body: z.string(),
    }),
  },
  async ({ seedDomain, contact }) => {
    const { subject, text } = buildEmail(contact, { seedDomain })
    const output = { to: contact.email, subject, body: text }
    return {
      structuredContent: output,
      content: [{ type: 'text', text: `To: ${contact.email}\nSubject: ${subject}\n\n${text}` }],
    }
  }
)

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('Outreach Pipeline MCP server running')
}

main().catch((error) => {
  console.error('Fatal error in main():', error)
  process.exit(1)
})
