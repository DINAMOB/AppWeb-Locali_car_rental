/**
 * Sign-in, sign-up, password and 2FA pages: the form centred, in a card from tablets on, instead
 * of a narrow column pinned left of an empty screen. Layout only: no data, nothing protected.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:rounded-panel md:shadow-card mx-auto w-full max-w-md md:border md:p-8">
      {children}
    </div>
  );
}
