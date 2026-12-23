export type ShopFeatureFlagsSnapshot = {
  payouts: boolean;
  thirdPartySales: boolean;
  originalSales: boolean;
  merchandise: boolean;
  /** Gallery print sales in the "Record a sale made outside the shop" dialog. */
  gallerySales: boolean;
};

export type ShopFeatureFlagsReader = {
  read(): ShopFeatureFlagsSnapshot;
};
