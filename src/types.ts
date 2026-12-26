export type Profile = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  is_verified: boolean
}

export type Conversation = {
  id: string
  user_one: string
  user_two: string
  updated_at: string
  last_message: string | null
  last_message_at: string | null
  last_message_sender_id: string | null
  contact: Profile
}

export type Message = {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  created_at: string
  media_path: string | null
  media_type: 'image' | 'video' | 'audio' | `audio/${string}` | null
  media_name: string | null
  media_url: string | null
}
