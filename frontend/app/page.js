"use client";

import { useState } from 'react';
import styles from './page.module.css';

export default function Home() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const apiEndpoint = process.env.NEXT_PUBLIC_API_ENDPOINT || 'http://localhost:3000';

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Please select a file');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const base64Data = event.target?.result?.split(',')[1];

        if (!base64Data) {
          setError('Error reading file');
          setLoading(false);
          return;
        }

        const payload = {
          source: 'nextjs-client',
          timestamp: new Date().toISOString(),
          filename: file.name.split('.')[0],
          data: base64Data,
        };

        try {
          const response = await fetch(`${apiEndpoint}/upload`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });

          const data = await response.json();

          if (response.ok && data.ok) {
            setResult({
              success: true,
              bucket: data.bucket,
              key: data.key,
              url: data.url,
              timestamp: data.timestamp,
            });
            setFile(null);
          } else {
            setError(data.error || 'File upload failed');
          }
        } catch (err) {
          setError(`Request error: ${err.message}`);
        }

        setLoading(false);
      };

      reader.readAsDataURL(file);
    } catch (err) {
      setError(`Error: ${err.message}`);
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h1 className={styles.title}>🚀 AWS S3 Upload Demo</h1>
        <p className={styles.subtitle}>
          Upload a file → Lambda processes → saved to S3
        </p>

        <div className={styles.uploadArea}>
          <label htmlFor="fileInput" className={styles.fileLabel}>
            {file ? `✅ ${file.name}` : '📁 Choose file'}
          </label>
          <input
            id="fileInput"
            type="file"
            onChange={handleFileSelect}
            disabled={loading}
            accept="*"
            className={styles.input}
          />
        </div>

        <button
          onClick={handleUpload}
          disabled={!file || loading}
          className={styles.uploadBtn}
        >
          {loading ? '⏳ Uploading...' : '📤 Upload'}
        </button>

        {error && <div className={styles.error}>❌ {error}</div>}

        {result && (
          <div className={styles.success}>
            <h3>✅ Success!</h3>
            <p>
              <strong>Bucket:</strong> {result.bucket}
            </p>
            <p>
              <strong>Key:</strong> <code>{result.key}</code>
            </p>
            <p>
              <strong>URL:</strong>{' '}
              <a href={result.url} target="_blank" rel="noopener noreferrer">
                {result.url}
              </a>
            </p>
            <p>
              <strong>Time:</strong> {new Date(result.timestamp).toLocaleString()}
            </p>
          </div>
        )}

        <div className={styles.info}>
          <h3>📋 Information</h3>
          <ul>
            <li>
              <strong>Frontend:</strong> Next.js (React)
            </li>
            <li>
              <strong>Backend:</strong> AWS Lambda
            </li>
            <li>
              <strong>Storage:</strong> Amazon S3
            </li>
            <li>
              <strong>API Gateway:</strong> HTTP endpoints
            </li>
            <li>
              <strong>Authentication:</strong> IAM Roles
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
