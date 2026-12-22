import { ProjectPaths } from '@core/config/paths';
import { IntegrationConfigFieldType } from '@core/integrations/enums/integration-config-field-type.enum';
import { MediaManager, StorageFactory } from '@fromcode119/media';
import { PrivateStorageDriverFactory } from '@core/integrations/providers/private-storage-driver-factory';
import { IIntegrationTypeDefinition } from '@core/integrations/interfaces/integration-type-definition.interface';
import path from 'path';

export class StorageIntegrationDefinition {
  static readonly definition: IIntegrationTypeDefinition<MediaManager> = {
  key: 'storage',
  label: 'File Storage',
  description: 'Provider used for storing and retrieving uploaded media and files.',
  defaultProvider: 'local',
  resolveFromEnv: () => {
    const driver = process.env.STORAGE_DRIVER || 'local';
    const config: Record<string, any> = {};

    if (driver === 'local') {
      // The ROOT: the driver below adds the site's directory on every write. Read here as the site's own
      // directory (this can first run inside a site's work), every file would land a second site level down.
      config.uploadDir = ProjectPaths.getUploadsRoot();
      config.publicUrlBase = process.env.STORAGE_PUBLIC_URL || '/uploads';
    } else if (driver === 's3') {
      config.region = process.env.STORAGE_S3_REGION || 'auto';
      config.bucket = process.env.STORAGE_S3_BUCKET || '';
      config.endpoint = process.env.STORAGE_S3_ENDPOINT;
      config.accessKeyId = process.env.STORAGE_S3_KEY || '';
      config.secretAccessKey = process.env.STORAGE_S3_SECRET || '';
      config.publicUrlBase = process.env.STORAGE_PUBLIC_URL;
    }

    return { provider: driver, config };
  },
  providers: [
    {
      key: 'local',
      label: 'Local File System',
      description: 'Stores files on the local disk of the server.',
      fields: [
        {
          name: 'uploadDir',
          label: 'Upload Directory',
          type: IntegrationConfigFieldType.TEXT,
          required: true,
          placeholder: 'public/uploads'
        },
        {
          name: 'publicUrlBase',
          label: 'Public URL Base',
          type: IntegrationConfigFieldType.TEXT,
          required: true,
          placeholder: '/uploads'
        }
      ],
      create: (config, context) => {
        const absolutePath = path.isAbsolute(config.uploadDir) 
          ? config.uploadDir 
          : path.resolve(context?.projectRoot || process.cwd(), config.uploadDir);
        return new MediaManager({
          // The site's own subdirectory of the operator's configured root, resolved per request. A
          // fixed string here is the boot-time value — no request, no site — so every site wrote into
          // the shared parent and could read what the others had put there.
          [MediaManager.PUBLIC_SPACE]: StorageFactory.create('local', {
            ...config,
            uploadDir: () => ProjectPaths.withTenantSubdirectory(absolutePath),
            sharedDir: absolutePath, // files from before the sites had directories, as `/uploads` serves them
          }),
          // The PARENT, deliberately: this only has to resolve outside the statically served tree,
          // and that is a property of the root rather than of any one site.
          [PrivateStorageDriverFactory.SPACE]: PrivateStorageDriverFactory.create(absolutePath),
        });
      }
    },
    {
      key: 's3',
      label: 'S3 Compatible Storage',
      description: 'Cloud storage using AWS S3 or compatible services (DigitalOcean Spaces, MinIO, etc.).',
      fields: [
        { name: 'region', label: 'Region', type: IntegrationConfigFieldType.TEXT, required: true, placeholder: 'us-east-1' },
        { name: 'bucket', label: 'Bucket Name', type: IntegrationConfigFieldType.TEXT, required: true },
        { name: 'endpoint', label: 'Endpoint URL', type: IntegrationConfigFieldType.TEXT, placeholder: 'https://...' },
        { name: 'accessKeyId', label: 'Access Key ID', type: IntegrationConfigFieldType.TEXT, required: true },
        { name: 'secretAccessKey', label: 'Secret Access Key', type: IntegrationConfigFieldType.PASSWORD, required: true },
        { name: 'publicUrlBase', label: 'Public URL Base', type: IntegrationConfigFieldType.TEXT, placeholder: 'https://cdn.example.com' }
      ],
      create: (config) => {
        const s3Config = {
          region: config.region,
          bucket: config.bucket,
          endpoint: config.endpoint,
          credentials: {
            accessKeyId: config.accessKeyId,
            secretAccessKey: config.secretAccessKey
          },
          publicUrlBase: config.publicUrlBase
        };
        // Private files stay on local disk even when public media lives in S3 — see
        // PrivateStorageDriverFactory for why. There is no served-uploads directory to collide with
        // in this configuration, so the containment check has nothing to compare against.
        return new MediaManager({
          [MediaManager.PUBLIC_SPACE]: StorageFactory.create('s3', s3Config as any),
          [PrivateStorageDriverFactory.SPACE]: PrivateStorageDriverFactory.create(''),
        });
      }
    }
  ]
};
}
