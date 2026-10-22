import { fireEvent, screen } from '@testing-library/react-native';
import { renderSignedInApp, TEST_USER } from '../../helpers/app';
import { TEST_PASSWORD } from '../../helpers/backend';

async function openDeleteAccount(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Delete account' }),
  );
  await screen.findByText('Your password');
}

async function confirmWith(email: string, password: string): Promise<void> {
  await fireEvent.changeText(
    screen.getByLabelText(`Type ${TEST_USER.email} to confirm`),
    email,
  );
  await fireEvent.changeText(screen.getByLabelText('Your password'), password);
}

// Closing the account from Profile, in the real App (signed in), over HTTP to a fake backend.
describe('delete account', () => {
  it('says what will happen before asking for anything', async () => {
    await renderSignedInApp();
    await openDeleteAccount();

    expect(screen.getByText(/erased 30 days later/)).toBeOnTheScreen();
    expect(
      screen.getByText(/Sign in again within those 30 days/),
    ).toBeOnTheScreen();
  });

  it('stays disabled until the email is typed and a password is given', async () => {
    const backend = await renderSignedInApp();
    await openDeleteAccount();
    const button = () =>
      screen.getByRole('button', { name: 'Delete my account' });
    expect(button()).toBeDisabled();

    await confirmWith('someone.else@example.com', TEST_PASSWORD);
    expect(button()).toBeDisabled();

    await confirmWith(TEST_USER.email, '');
    expect(button()).toBeDisabled();
    expect(backend.requests('DELETE', '/users/me')).toHaveLength(0);
  });

  it('keeps the account and says so when the password is wrong', async () => {
    const backend = await renderSignedInApp();
    await openDeleteAccount();

    await confirmWith(TEST_USER.email, 'not-the-password');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Delete my account' }),
    );

    expect(
      await screen.findByText('That password isn’t right.'),
    ).toBeOnTheScreen();
    expect(backend.requests('DELETE', '/users/me')).toHaveLength(1);
    expect(screen.getByText('Your password')).toBeOnTheScreen();
  });

  it('closes the account, signs out, and tells the sign-in screen how to undo it', async () => {
    const backend = await renderSignedInApp();
    await openDeleteAccount();

    // The email is accepted in any case, with spaces around it.
    await confirmWith(`  ${TEST_USER.email.toUpperCase()} `, TEST_PASSWORD);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Delete my account' }),
    );

    expect(
      await screen.findByText(/will be erased on 20 November 2026/),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/Sign in before then to keep it/),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeOnTheScreen();
    const [request] = backend.requests('DELETE', '/users/me');
    expect(request?.body).toEqual({ password: TEST_PASSWORD });
  });

  it('goes back without sending anything from "Keep my account"', async () => {
    const backend = await renderSignedInApp();
    await openDeleteAccount();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Keep my account' }),
    );

    expect(await screen.findByLabelText('Garments: 14')).toBeOnTheScreen();
    expect(backend.requests('DELETE', '/users/me')).toHaveLength(0);
  });
});
