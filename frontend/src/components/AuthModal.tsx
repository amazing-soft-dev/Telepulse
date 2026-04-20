import { LabeledField, Modal, PrimaryButton } from './ui';

export function AuthModal({
  open,
  authStep,
  phone,
  code,
  isLoading,
  onClose,
  onPhoneChange,
  onCodeChange,
  onSendCode,
  onSignIn,
  onBack,
}: {
  open: boolean;
  authStep: 'phone' | 'code';
  phone: string;
  code: string;
  isLoading: boolean;
  onClose: () => void;
  onPhoneChange: (value: string) => void;
  onCodeChange: (value: string) => void;
  onSendCode: () => void;
  onSignIn: () => void;
  onBack: () => void;
}) {
  if (!open) return null;

  return (
    <Modal title="Link Telegram Account" onClose={onClose}>
      {authStep === 'phone' ? (
        <div className="space-y-4">
          <LabeledField label="Phone Number">
            <input value={phone} onChange={event => onPhoneChange(event.target.value)} placeholder="Leave blank to use .env, or enter manually" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
          </LabeledField>
          <PrimaryButton onClick={onSendCode} disabled={isLoading}>{isLoading ? 'Sending...' : 'Send Authentication Code'}</PrimaryButton>
        </div>
      ) : (
        <div className="space-y-4">
          <LabeledField label="Verification Code">
            <input value={code} onChange={event => onCodeChange(event.target.value)} placeholder="12345" className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-center text-2xl tracking-[0.5em] text-slate-50 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400" />
          </LabeledField>
          <PrimaryButton onClick={onSignIn} disabled={isLoading}>{isLoading ? 'Authenticating...' : 'Sign In'}</PrimaryButton>
          <button onClick={onBack} className="w-full text-xs text-slate-400 hover:text-slate-200">Back to Phone Number</button>
        </div>
      )}
    </Modal>
  );
}
