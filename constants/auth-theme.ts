import { StyleSheet } from 'react-native';
import { Colors } from './colors';

export const brandGradient = [Colors.primary, Colors.primaryDark] as const;
export const mobileSpacing = { xs: 8, sm: 12, md: 16, page: 20, lg: 24 } as const;
export const mobileType = {
  brand: { fontSize: 22, fontWeight: '800' },
  navigation: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
} as const;

const { xs, sm, md, page, lg } = mobileSpacing;

export const authStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  formWrapper: { paddingHorizontal: page },
  formSection: {
    width: "100%", maxWidth: 480, alignSelf: "center", marginTop: -lg,
    padding: page, backgroundColor: Colors.card, borderRadius: 24,
    borderWidth: 1, borderColor: Colors.border,
  },
  welcomeText: { ...mobileType.brand, color: Colors.text, marginBottom: xs },
  subtitleText: { ...mobileType.body, color: Colors.textSecondary, marginBottom: lg },
  inputGroup: { gap: md },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "700", color: Colors.text },
  inputContainer: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.background,
    borderRadius: 16, paddingHorizontal: md, paddingVertical: sm, gap: sm,
    borderWidth: 1, borderColor: Colors.border, minHeight: 52,
  },
  inputActive: { borderColor: Colors.primary },
  input: { flex: 1, fontSize: 16, color: Colors.text, padding: 0 },
  primaryButton: { borderRadius: 16, overflow: 'hidden' },
  primaryButtonDisabled: { opacity: 0.55 },
  primaryGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: md, gap: xs },
  primaryButtonText: { fontSize: 16, fontWeight: "700", color: Colors.white },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: lg, gap: sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dividerText: { fontSize: 13, color: Colors.textSecondary },
  socialRow: { flexDirection: 'row', gap: sm },
  socialButton: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.card, borderRadius: 16, paddingVertical: sm, gap: xs,
    borderWidth: 1, borderColor: Colors.border, minHeight: 48,
  },
  socialIcon: { width: 22, height: 22 },
  socialButtonText: { ...mobileType.body, fontWeight: '600', color: Colors.text },
  footerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: lg },
  footerText: { ...mobileType.body, color: Colors.textSecondary },
  footerLink: { ...mobileType.body, fontWeight: '700', color: Colors.primary },
});
