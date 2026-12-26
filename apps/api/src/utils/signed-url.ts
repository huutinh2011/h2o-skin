import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

function s3Client() {
  const production = process.env.NODE_ENV === 'production';
  const endpoint = process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY;
  const secretAccessKey = process.env.S3_SECRET_KEY;
  if (production && (!endpoint || !accessKeyId || !secretAccessKey)) {
    throw new Error('Production requires S3_PUBLIC_ENDPOINT, S3_ACCESS_KEY and S3_SECRET_KEY.');
  }
  return new S3Client({
    endpoint: endpoint ?? 'http://localhost:9000',
    region: process.env.S3_REGION ?? 'us-east-1',
    credentials: {
      accessKeyId: accessKeyId ?? 'minioadmin',
      secretAccessKey: secretAccessKey ?? 'minioadmin'
    },
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false'
  });
}

export async function createSignedGetUrl(objectKey: string) {
  const ttl = Number(process.env.SIGNED_URL_TTL_SECONDS ?? 300);
  return getSignedUrl(s3Client(), new GetObjectCommand({
    Bucket: process.env.S3_BUCKET_CLINICAL ?? 'dermacare-clinical',
    Key: objectKey
  }), { expiresIn: ttl });
}

export async function createSignedUploadUrl(objectKey: string, contentType = 'application/octet-stream') {
  const ttl = Number(process.env.SIGNED_URL_TTL_SECONDS ?? 300);
  return getSignedUrl(s3Client(), new PutObjectCommand({
    Bucket: process.env.S3_BUCKET_CLINICAL ?? 'dermacare-clinical',
    Key: objectKey,
    ContentType: contentType
  }), { expiresIn: ttl });
}
