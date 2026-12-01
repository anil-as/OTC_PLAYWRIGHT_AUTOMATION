import { LoadingPage } from '../utils/Loading';

/** Login screen controls; JdeSession supplies the URL/credentials and checks the dashboard. */
export class LoginPage extends LoadingPage {
  async navigate(url: string) {
    await this.page.goto(url);
  }

  async login(userId: string, password: string) {
    // Accessible names come from the recorded login page and avoid environment-specific IDs.
    await this.page.getByRole('textbox', { name: 'User ID' }).fill(userId);
    await this.page.getByRole('textbox', { name: 'Password' }).fill(password);
    await this.page.getByRole('button', { name: 'Sign In' }).click();
  }

}
