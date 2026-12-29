// File role: Provides shared workflow utility behavior in data_browser.ts.

import type { Page } from '@playwright/test';
import { DataBrowserForm } from '../common/form';
import { FastpathPage } from './fastpath';

/** Prepare the popup without choosing a table, data source or executing a query. */
export class DataBrowser {
  private popup?: Page;

  constructor(private readonly shell: Page) {}

  async open(): Promise<Page> {
    if (this.popup && !this.popup.isClosed()) throw new Error('Data Browser is already open.');
    this.popup = await new FastpathPage(this.shell).open_popup('Databrowser');
    await new DataBrowserForm(this.popup).prepare_table_mode();
    return this.popup;
  }

  get_page(): Page {
    if (!this.popup || this.popup.isClosed()) throw new Error('Open the third-session Data Browser before using it.');
    return this.popup;
  }

  async verify_ready() {
    await new DataBrowserForm(this.get_page()).verify_ready();
  }
}

