import { createLead, validateLead } from '@/lib/leads';

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const { lead, errors } = validateLead(body);
  if (errors) return Response.json({ error: 'Please fix the errors', errors }, { status: 400 });
  try {
    const result = await createLead(lead);
    if (!result) {
      return Response.json({ error: 'This mobile number has already sent an enquiry for this service' }, { status: 409 });
    }
    // Customers do not need to know which providers received the lead.
    return Response.json({ leadId: result.leadId, status: result.status }, { status: 201 });
  } catch (error) {
    console.error(error);
    return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
