import { ImageResponse } from 'next/og'

// BGM's link-preview image (WhatsApp, LinkedIn, Google, X). Generated, so no
// third-party image host is involved. Gym websites set their own image.
export const revalidate = 86400

export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #0b0b0d 0%, #17171a 60%, #2a0f12 100%)', color: '#fff', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #e5484d, #ff6369)', fontSize: 40, fontWeight: 800 }}>BGM</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 44, fontWeight: 800 }}>BGM</div>
            <div style={{ fontSize: 28, color: '#a1a1aa' }}>Best Gym Manager</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.1, letterSpacing: -2 }}>Your gym runs. BGM handles the rest.</div>
          <div style={{ fontSize: 30, color: '#d4d4d8' }}>Memberships · QR attendance · Payments · Trainers · Live gym traffic</div>
        </div>
        <div style={{ fontSize: 26, color: '#ff6369' }}>bestgymmanager.in</div>
      </div>
    ),
    { width: 1200, height: 630 }
  )
}
