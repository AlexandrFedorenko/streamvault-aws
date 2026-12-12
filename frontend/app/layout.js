import { Inter, Space_Grotesk } from 'next/font/google';
import Nav from '../components/Nav';
import './globals.css';

const inter = Inter({ subsets: ['latin', 'cyrillic'], variable: '--font-body' });
const grotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-display' });

export const metadata = {
  title: 'StreamVault',
  description: 'Serverless video streaming on AWS — S3, Lambda, Step Functions, DynamoDB, Kinesis and AI via OpenRouter.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body>
        <Nav />
        <main>{children}</main>
        <footer className="footer">
          <span>StreamVault · a serverless AWS showcase</span>
          <a href="/architecture/">How it works →</a>
        </footer>
      </body>
    </html>
  );
}
