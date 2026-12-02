import { useEffect, useMemo, useState } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useAuth } from '../../../context/AuthContext'
import DatePicker from '../../../components/popup/DatePicker'
import { dbg, useDebugMount } from '../../../assets/utils/debugLogger'
import BottomSpacer from '../../../components/BottomSpacer'

import { useThemedStyles } from '../../../context/themeStore'
import { SPACING, BORDER_RADIUS } from '../../../Theme/StyleConstants'
import { verticalScale, moderateScale, scaleFont } from '../../../Theme/ScalableStyles'

const FORBIDDEN_WORDS = [
  'admin',
  'administrator',
  'mod',
  'moderator',
  'boiskoplus',
  'boisko',
  'support',
  'help',
  'system',
  'root',
  'superuser',
  'owner',
  'official',
]

const NICKNAME_REGEX = /^[a-zA-Z0-9_]+$/
const POLISH_NAME_REGEX = /^[a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ\s-]+$/

const toInputDate = (value) => {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const isValidIsoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return false
  }

  return date.toISOString().slice(0, 10) === value
}

const parseIsoDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }

  const [yearStr, monthStr, dayStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)

  if (!year || !month || !day) {
    return null
  }

  const parsed = new Date(year, month - 1, day)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() + 1 !== month ||
    parsed.getDate() !== day
  ) {
    return null
  }

  return parsed
}

const ProfileEdit = () => {
  dbg('ProfileEditScreen')
  useDebugMount('ProfileEditScreen')
  const router = useRouter()
  const { user, loading: authLoading, updateProfile } = useAuth()
  const { styles, colors } = useThemedStyles(createStyles)

  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    nickName: '',
    name: '',
    surname: '',
    age: '',
  })
  const [errors, setErrors] = useState({})

  const isInitialLoading = useMemo(() => authLoading || !user, [authLoading, user])

  useEffect(() => {
    if (!user) return

    setFormData({
      nickName: user.nickName || '',
      name: user.name || '',
      surname: user.surname || '',
      age: toInputDate(user.age),
    })
  }, [user])

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    // Wyczyść błąd przy edycji
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }))
    }
  }

  const validate = () => {
    const newErrors = {}

    const trimmedNickName = formData.nickName.trim()
    const trimmedName = formData.name.trim()
    const trimmedSurname = formData.surname.trim()
    const normalizedNick = trimmedNickName.toLowerCase()

    if (!trimmedNickName) {
      newErrors.nickName = 'Nickname jest wymagany'
    } else if (trimmedNickName.length < 3 || trimmedNickName.length > 20) {
      newErrors.nickName = 'Nickname musi mieć od 3 do 20 znaków'
    } else if (!NICKNAME_REGEX.test(trimmedNickName)) {
      newErrors.nickName =
        'Nick może zawierać tylko litery, cyfry i podkreślenie'
    } else {
      const forbiddenMatch = FORBIDDEN_WORDS.find((word) =>
        normalizedNick.includes(word)
      )
      if (forbiddenMatch) {
        newErrors.nickName = `Nick nie może zawierać słowa "${forbiddenMatch}"`
      }
    }

    if (!trimmedName) {
      newErrors.name = 'Imię jest wymagane'
    } else if (trimmedName.length < 1 || trimmedName.length > 20) {
      newErrors.name = 'Imię musi mieć od 1 do 20 znaków'
    } else if (!POLISH_NAME_REGEX.test(trimmedName)) {
      newErrors.name = 'Imię może zawierać tylko litery'
    }

    if (!trimmedSurname) {
      newErrors.surname = 'Nazwisko jest wymagane'
    } else if (trimmedSurname.length < 1 || trimmedSurname.length > 20) {
      newErrors.surname = 'Nazwisko musi mieć od 1 do 20 znaków'
    } else if (!POLISH_NAME_REGEX.test(trimmedSurname)) {
      newErrors.surname = 'Nazwisko może zawierać tylko litery'
    }

    if (formData.age && !isValidIsoDate(formData.age.trim())) {
      newErrors.age = 'Data urodzenia musi być poprawną datą (YYYY-MM-DD)'
    }

    if (formData.age) {
      const parsedDate = parseIsoDate(formData.age.trim())
      if (parsedDate && parsedDate < new Date(1900, 0, 1)) {
        newErrors.age = 'Podaj prawidłową datę urodzenia'
      }
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async () => {
    if (!validate()) {
      return
    }

    setLoading(true)

    try {
      const payload = {
        nickName: formData.nickName.trim(),
        name: formData.name.trim(),
        surname: formData.surname.trim(),
      }

      if (formData.age.trim()) {
        payload.age = formData.age.trim()
      }

      const result = await updateProfile(payload)

      if (!result.success) {
        const backendMessage =
          Array.isArray(result.error) ? result.error.join('\n') : result.error
        Alert.alert('Błąd', backendMessage || 'Nie udało się zaktualizować profilu')
        return
      }

      Alert.alert('Sukces', 'Profil został zaktualizowany', [
        {
          text: 'OK',
          onPress: () => router.back(),
        },
      ])
    } catch (error) {
      Alert.alert('Błąd', 'Nie udało się zaktualizować profilu')
    } finally {
      setLoading(false)
    }
  }

  const handleGoBack = () => {
    router.back()
  }

  if (isInitialLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size='large' color={colors.PrimaryGreen} />
        <Text style={styles.loadingText}>Ładowanie danych profilu...</Text>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      pointerEvents='box-none'
    >
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={handleGoBack}
          style={({ pressed }) => [
            styles.backIconButton,
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name='arrow-back' size={moderateScale(24, 0.35)} color={colors.PrimaryGreen} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Ionicons name='create' size={moderateScale(24, 0.35)} color={colors.PrimaryGreen} />
          <Text style={styles.headerText}>Edytuj Profil</Text>
        </View>
        <View style={{ width: moderateScale(40, 0.35) }} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps='handled'
      >
        {/* Form */}
        <View style={styles.formContainer}>
          {/* Nickname */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Nickname *</Text>
            <TextInput
              style={[styles.input, errors.nickName && styles.inputError]}
              value={formData.nickName}
              onChangeText={(value) => handleChange('nickName', value)}
              placeholder='Twój nickname'
              placeholderTextColor={colors.thirdText}
              maxLength={20}
              autoCapitalize='none'
            />
            {errors.nickName && (
              <Text style={styles.errorText}>{errors.nickName}</Text>
            )}
            <Text style={styles.helperText}>
              {formData.nickName.length}/20 znaków
            </Text>
          </View>

          {/* Imię */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Imię *</Text>
            <TextInput
              style={[styles.input, errors.name && styles.inputError]}
              value={formData.name}
              onChangeText={(value) => handleChange('name', value)}
              placeholder='Twoje imię'
              placeholderTextColor={colors.thirdText}
              autoCapitalize='words'
            />
            {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}
          </View>

          {/* Nazwisko */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Nazwisko *</Text>
            <TextInput
              style={[styles.input, errors.surname && styles.inputError]}
              value={formData.surname}
              onChangeText={(value) => handleChange('surname', value)}
              placeholder='Twoje nazwisko'
              placeholderTextColor={colors.thirdText}
              autoCapitalize='words'
            />
            {errors.surname && (
              <Text style={styles.errorText}>{errors.surname}</Text>
            )}
          </View>

          {/* Data urodzenia */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Data urodzenia</Text>
            <View style={[styles.inputDateWrapper, errors.age && styles.inputError]}>
              <DatePicker
                value={formData.age}
                onChange={(value) => handleChange('age', value)}
                minimumDate={new Date(1900, 0, 1)}
                maximumDate={new Date()}
              />
            </View>
            {/* Pozostawiamy format jako hint dla spójności z walidacją backendu */}
            {/* value formatujemy do YYYY-MM-DD i taki payload wysyłamy do API */}
            {errors.age && <Text style={styles.errorText}>{errors.age}</Text>}
          </View>

          {/* Submit Button */}
          <Pressable
            style={({ pressed }) => [
              styles.submitButton,
              loading && styles.submitButtonDisabled,
              pressed && { opacity: 0.8 },
            ]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size='small' color={colors.background} />
            ) : (
              <>
                <Ionicons name='save' size={20} color={colors.background} />

                <Text style={styles.submitButtonText}>Zapisz zmiany</Text>
              </>
            )}
          </Pressable>

          {/* Cancel Button */}
          <Pressable
            style={({ pressed }) => [
              styles.cancelButton,
              pressed && { opacity: 0.8 },
            ]}
            onPress={handleGoBack}
            disabled={loading}
          >
            <Ionicons name='close' size={moderateScale(20, 0.35)} color={colors.primaryText} />
            <Text style={styles.cancelButtonText}>Anuluj</Text>
          </Pressable>
        </View>
        <BottomSpacer />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export default ProfileEdit

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: verticalScale(12),
    fontSize: scaleFont(16, 0.35),
    fontFamily: 'Inter-Regular',
    color: colors.primaryText,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: verticalScale(16),
    paddingHorizontal: SPACING.md,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  backIconButton: {
    width: moderateScale(40, 0.35),
    height: moderateScale(40, 0.35),
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerText: {
    fontSize: scaleFont(22, 0.45),
    fontFamily: 'BarlowCondensed-ExtraBold',
    color: colors.primaryText,
    marginLeft: SPACING.sm,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: verticalScale(40),
  },
  formContainer: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.lg,
  },
  inputGroup: {
    marginBottom: verticalScale(20),
  },
  label: {
    fontSize: scaleFont(14, 0.35),
    fontFamily: 'BarlowCondensed-Bold',
    color: colors.PrimaryGreen,
    marginBottom: verticalScale(8),
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: BORDER_RADIUS.md,
    minHeight: verticalScale(40),
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontSize: scaleFont(16, 0.35),
    fontFamily: 'Inter-Regular',
    color: colors.primaryText,
  },
  inputDateWrapper: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: BORDER_RADIUS.md,
    minHeight: verticalScale(40),
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  inputError: {
    borderColor: colors.Danger,
  },
  errorText: {
    fontSize: scaleFont(12, 0.3),
    fontFamily: 'Inter-Regular',
    color: colors.Danger,
    marginTop: verticalScale(4),
  },
  helperText: {
    fontSize: scaleFont(11, 0.3),
    fontFamily: 'Inter-Regular',
    color: colors.thirdText,
    marginTop: verticalScale(4),
    textAlign: 'right',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.PrimaryGreen,
    borderRadius: BORDER_RADIUS.md,
    paddingVertical: verticalScale(16),
    marginTop: verticalScale(10),
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitButtonText: {
    fontSize: scaleFont(16, 0.35),
    fontFamily: 'BarlowCondensed-Bold',
    color: colors.background,
    marginLeft: SPACING.sm,
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.primaryText,
    borderRadius: BORDER_RADIUS.md,
    paddingVertical: verticalScale(14),
    marginTop: verticalScale(12),
  },
  cancelButtonText: {
    fontSize: scaleFont(16, 0.35),
    fontFamily: 'BarlowCondensed-Bold',
    color: colors.primaryText,
    marginLeft: SPACING.sm,
  },
})
