export default class PricelistsTest {
  constructor(page) {
    this.page = page;
    this.currencyFilter = page.getByLabel('Currency');
    this.monthFilter = page.getByLabel('Month');
    this.buyingProgramTypesFilter = page.getByLabel('Buying program types');
    this.clearAllFilters = page.locator('.sidebar-clear-btn');
    this.regionFilter = page.locator('[aria-label="Region"].filter-header');
    this.profile = page.locator('.feds-profile');
    this.signOut = page.locator('.feds-profile-action');
    this.firstRegionCell = page.locator('td[headers="region"]').first();
    this.includeEndPricelists = page.getByRole('switch', { name: 'Include end user price lists' });
    this.searchField = page.getByRole('searchbox', { name: 'Search' });
    this.xButton = page.getByLabel('Reset');
    this.cells = page.locator('td[headers="type"]');
    this.resultsSummary = page.locator('.pricelist-results-summary');
    this.priceListGNav = page.locator('a.feds-navLink[href*="/channelpartners/home/pricelists/"]');
  }

  regionCellsWithText(text) {
    // Region cells may render "Asia Pacific,Korea" with or without a space after the comma
    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/,\s*/g, ',\\s*');
    return this.page.locator('td[headers="region"]').filter({ hasText: new RegExp(escaped) });
  }

  // Summary renders as "Results: <total> Total | <direct> Direct | <endUser> End user"
  async getResultsCounts() {
    const text = await this.resultsSummary.textContent();
    const [total, direct, endUser] = text.match(/\d+/g).map(Number);
    return { total, direct, endUser };
  }

  filterByLabel(label) {
    return this.page.locator('.filter').filter({ has: this.filterHeaderByAriaLabel(label) });
  }

  async selectFirstCheckboxInFilter(label) {
    const header = this.filterHeaderByAriaLabel(label);
    await header.click();
    await this.filterByLabel(label).locator('ul.filter-list sp-checkbox').first().click();
    await header.click();
  }

  async clearFilter(label) {
    await this.filterByLabel(label).locator('.filter-selected-tags-count-btn').click();
  }

  filterHeaderByAriaLabel(label) {
    return this.page.locator(`[aria-label="${label}"].filter-header`);
  }

  async checkBox(checkBox, exact) {
    return this.page.getByRole('checkbox', { name: `${checkBox}`, exact });
  }

  async monthCheckBoxGet(index) {
    const checkbox = this.page.locator('ul.filter-list').nth(1).locator('sp-checkbox').nth(index);
    const text = await checkbox.textContent();
    return text.trim();
  }

  // eslint-disable-next-line class-methods-use-this
  async filterMonth(filter) {
    await filter.click();
  }

  async clickMonthCheckboxByDate(dateText) {
    const checkbox = this.page.locator('ul.filter-list').nth(1).locator(`sp-checkbox:has-text("${dateText}")`);
    await checkbox.click();
  }

  async filterPricelists(filter, checkBoxName, exactMatch = false) {
    await filter.click();
    const checkBox = await this.checkBox(checkBoxName, exactMatch);
    await checkBox.click();
    await filter.click();
  }

  async searchPriceList(searchKeyWord) {
    const { searchField } = this;
    await searchField.fill(searchKeyWord);
    await searchField.press('Enter');
  }

  async priceListsCount() {
    const { cells } = this;
    return cells.count();
  }

  async includeEndUserPricelists() {
    const { includeEndPricelists } = this;
    await includeEndPricelists.click();
  }
}
