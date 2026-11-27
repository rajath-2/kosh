import { trigger } from 'react-native-haptic-feedback';

/** Haptics never throw: a missing engine or disabled setting must not break the action that triggered them. */
const safe = (type: Parameters<typeof trigger>[0]) => { try { trigger(type); } catch { /* no haptic engine */ } };
export const hapticLight = () => safe('impactLight');
export const hapticSuccess = () => safe('notificationSuccess');
