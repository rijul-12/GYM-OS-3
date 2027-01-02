import { ImageResponse } from 'next/og'

// BGM's site icon (browser tab, Google results, home-screen shortcut).
export const revalidate = 86400

export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 112, background: 'linear-gradient(135deg, #e5484d, #ff6369)', color: '#fff', fontSize: 190, fontWeight: 800, fontFamily: 'sans-serif', letterSpacing: -6 }}>BGM</div>
    ),
    { width: 512, height: 512 }
  )
}
