type Permission = 'chat_academic' | 'chat_history' | 'chat_study_memory';
export type ChatPreferences = Record<Permission, boolean> & { chat_consent?: boolean };

export function allowsChatContext(preferences: ChatPreferences | null, permission: Permission) {
  // The hosted schema predating chat_consent has false defaults for all three permissions.
  return preferences?.[permission] === true && (preferences.chat_consent === undefined || preferences.chat_consent === true);
}
