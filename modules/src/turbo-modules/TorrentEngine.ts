import {TurboModuleRegistry, type KeplerTurboModule} from '@amazon-devices/keplerscript-turbomodule-api';
export interface TorrentEngine extends KeplerTurboModule {
  openStream: (magnet: string, fileIndex: number) => string;
  openAt: (address: string, seconds: number, from: number) => Promise<string>;
  discoverReceivers: () => Promise<string>;
  castVideo: (receiver: string, url: string, seconds: number) => Promise<string>;
  stopStream: () => void;
}
export default TurboModuleRegistry.getEnforcing<TorrentEngine>('TorrentEngine');
