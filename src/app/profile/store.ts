import { useLocalStorage } from '@vueuse/core'

export const profileName = useLocalStorage('open-pencil:profile-name', 'Designer')
