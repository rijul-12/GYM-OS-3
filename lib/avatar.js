export function getInitials(name) {
    if (!name) return 'U';
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return 'U';
}

// Muted tones that keep white initials readable (≥ 4.5:1) in both themes.
const PALETTE = ['#b4413c', '#a85a24', '#8a6d12', '#3b7a4c', '#2a7570', '#2e6a9e', '#5450b0', '#7548a3', '#a3426f', '#55606e'];

/** Stable, readable background colour derived from the name. */
export function getAvatarColor(name) {
    const s = String(name || 'User');
    let hash = 0;
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
    return PALETTE[Math.abs(hash) % PALETTE.length];
}
