import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { TrailerSealPage } from '../pages/OTC/48/07_TRAILER_SEAL';
import { readTrailerSealInput, readTrailerSealLoadNumber } from '../utils/excelReader';
import { otc48State } from './02_SALES_ORDER_ENTRY.step';

const { Given, When, Then } = createBdd();

Given('I have a configured existing load for trailer and seal information', async ({ page }) => {
  otc48State(page).trailerSealLoadNumber = readTrailerSealLoadNumber();
});

Given('I load and validate the trailer and seal inputs', async ({ page }) => {
  otc48State(page).trailerSealInput = readTrailerSealInput();
});

When('I add trailer and seal information for the current load in the main session', async ({ page }) => {
  const state = otc48State(page);
  const loadNumber = state.loadBuildResult?.loadNumber || state.trailerSealLoadNumber;
  if (!loadNumber) throw new Error('Provide a current load number before adding trailer/seal information.');
  if (!state.trailerSealInput) throw new Error('Load and validate trailer/seal inputs first.');
  state.trailerSealResult = await new TrailerSealPage(page).add(loadNumber, state.trailerSealInput);
});

Then('the trailer and seal save is submitted for the current load', async ({ page }) => {
  const state = otc48State(page);
  expect(state.trailerSealResult).toEqual({
    loadNumber: state.loadBuildResult?.loadNumber || state.trailerSealLoadNumber,
    trailerId: state.trailerSealInput?.trailerId,
    sealNumber: state.trailerSealInput?.sealNumber,
    saveSubmitted: true,
  });
});
