'use server'

// Public gym websites: the only server action a visitor can call.
// The gym is resolved from the site's slug on the server, and only a live,
// published site accepts submissions.
import { adminDb } from '@/lib/firebase/server'
import { clientIp, hit } from '@/lib/server/rate-limit'
import { notify, } from '@/lib/server/notify'
import { getGymContext, gymDisplayName } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'
import { validateSlug } from '@/lib/domain/website/slug'
import { validateEnquiry, looksLikeBot, ENQUIRY_TYPES } from '@/lib/domain/website/enquiry'
import { dateKey } from '@/lib/domain/dates'
import { getLiveSiteBySlug, getPublicCatalog } from '@/lib/server/website/store'
import { createEnquiry } from '@/lib/server/website/enquiries'

const GENERIC = 'Sorry, your details could not be sent. Please try again or contact the gym directly.'

export async function submitEnquiry(slugRaw, input = {}) {
  if (!adminDb) return { error: GENERIC }
  const v = validateSlug(slugRaw)
  if (v.error) return { error: GENERIC }

  // Bots get a convincing "thank you" and nothing is stored.
  if (looksLikeBot({ website: input.website, startedAt: input.startedAt })) return { success: true, applicationId: null }

  const ip = await clientIp()
  const perIp = await hit('website_enquiry_ip', ip, { limit: 8, windowSeconds: 3600 })
  if (!perIp.ok) return { error: 'Too many requests from your connection. Please try again later.' }

  const site = await getLiveSiteBySlug(v.slug)
  if (!site || site.status !== 'live') return { error: 'This website is not accepting applications right now.' }
  if (!(await isEnabled('website_studio', site.gymId))) return { error: 'This website is not accepting applications right now.' }
  const perGym = await hit('website_enquiry_gym', site.gymId, { limit: 200, windowSeconds: 3600 })
  if (!perGym.ok) return { error: 'The gym is receiving a lot of requests. Please try again in a little while.' }

  const [{ gym, tz }, catalog] = await Promise.all([getGymContext(site.gymId), getPublicCatalog(site.gymId)])
  const shown = new Set((site.content.pages || []).flatMap(p => p.sections || []).filter(s => s.type === 'plans').flatMap(s => s.props.planIds || []))
  const plans = catalog.plans.filter(p => shown.size === 0 || shown.has(p.id))
  const res = validateEnquiry(input, { plans, requireDob: site.content.info?.requireDob === true, todayKey: dateKey(new Date(), tz) })
  if (res.error) return { error: res.error, field: res.field }

  const perPhone = await hit('website_enquiry_phone', `${site.gymId}|${res.enquiry.phone}`, { limit: 5, windowSeconds: 86400 })
  if (!perPhone.ok) return { error: 'You have already sent several requests today. The gym will contact you soon.' }

  try {
    const saved = await createEnquiry(site.gymId, res.enquiry, { source: 'website', page: String(input.page || '').slice(0, 40) || null })
    if (!saved.duplicate) {
      await notify({
        gymId: site.gymId, targetRole: 'owner',
        title: `New ${ENQUIRY_TYPES[res.enquiry.type].toLowerCase()} from your website`,
        message: `${res.enquiry.name}${res.enquiry.planName ? ` · ${res.enquiry.planName}` : ''} (${saved.applicationId})`,
        url: `/website-studio/enquiries?open=${saved.id}`,
      })
      notifyOwnerByEmail(gym, res.enquiry, saved.applicationId).catch(() => { })
    }
    return { success: true, applicationId: saved.applicationId, gymName: gymDisplayName(gym) }
  } catch (e) {
    console.error('website enquiry failed:', e.message)
    return { error: GENERIC }
  }
}

async function notifyOwnerByEmail(gym, e, appId) {
  const to = gym?.ownerEmail || gym?.email
  if (!to) return
  const { sendEmail } = await import('@/lib/email')
  const { getAppUrl } = await import('@/lib/url-builder')
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  await sendEmail({
    to,
    subject: `New ${ENQUIRY_TYPES[e.type].toLowerCase()}: ${e.name}`,
    headline: 'New enquiry from your website',
    greeting: 'Hi,',
    bodyHtml: `<p><strong>${esc(e.name)}</strong> sent a ${esc(ENQUIRY_TYPES[e.type].toLowerCase())} (${esc(appId)}).</p><p>Phone: ${esc(e.phone)}${e.email ? `<br>E-mail: ${esc(e.email)}` : ''}${e.planName ? `<br>Plan: ${esc(e.planName)}` : ''}</p>`,
    button: { text: 'Open in BGM', url: `${getAppUrl()}/website-studio/enquiries` },
  })
}
