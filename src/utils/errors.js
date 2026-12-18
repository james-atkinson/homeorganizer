import { computed, reactive } from 'vue';

// Problems shown in the error banner, by source, so one area recovering does
// not hide another's error and one error does not overwrite another.
const errors = reactive({});

/** Show `messageOrError` in the banner under `key` (e.g. 'calendar'). */
export function reportError(key, messageOrError) {
  const message = messageOrError instanceof Error
    ? messageOrError.message
    : String(messageOrError ?? '');
  errors[key] = message || 'An unexpected error occurred';
}

/** Remove `key`'s message once that area works again. */
export function clearError(key) {
  delete errors[key];
}

export const errorMessages = computed(() => Object.values(errors));
