import { IMarketplaceCoreInfo } from '@marketplace-client/interfaces/marketplace-core-info.interface';
import { MarketplacePlugin } from '@marketplace-client/marketplace-plugin';
import { IMarketplaceTheme } from '@marketplace-client/interfaces/marketplace-theme.interface';
import { IMarketplaceAppearance } from '@marketplace-client/interfaces/marketplace-appearance.interface';

export interface IMarketplaceData {
  version?: string;
  lastUpdated?: string;
  core?: IMarketplaceCoreInfo;
  plugins: MarketplacePlugin[];
  themes: IMarketplaceTheme[];
  appearances?: IMarketplaceAppearance[];
}
