import type { Profile } from '../types'

export function Avatar({
  profile,
  size = 'normal',
}: {
  profile: Pick<Profile, 'display_name' | 'username' | 'avatar_url'>
  size?: 'normal' | 'small' | 'large'
}) {
  const initials = (profile.display_name || profile.username).trim().slice(0, 1).toUpperCase()
  return (
    <div className={`avatar avatar-${size}`} aria-label={profile.display_name || profile.username}>
      {profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials}
    </div>
  )
}
