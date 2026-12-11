import type { Page } from '@playwright/test';
import { DataBrowserForm } from '../common/form';
import { FastpathPage } from './Fastpath';

/** Prepare the popup without choosing a table, data source or executing a query. */
export class DataBrowser {
  private popup?: Page;

  constructor(private readonly shell: Page) {}

  async open(): Promise<Page> {
    if (this.popup && !this.popup.isClosed()) throw new Error('Data Browser is already open.');
    this.popup = await new FastpathPage(this.shell).openPopup('Databrowser');
    await new DataBrowserForm(this.popup).prepareTableMode();
    return this.popup;
  }

  getPage(): Page {
    if (!this.popup || this.popup.isClosed()) throw new Error('Open the third-session Data Browser before using it.');
    return this.popup;
  }

  async verifyReady() {
    await new DataBrowserForm(this.getPage()).verifyReady();
  }
}

