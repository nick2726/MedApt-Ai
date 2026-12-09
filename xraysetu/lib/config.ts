/**
 * Configuration utility for determining app environment mode
 */

/**
 * Checks if the application is running in Demo Mode
 * Demo Mode is enabled when NEXT_PUBLIC_API_URL contains the word "demo" (case insensitive)
 * 
 * @returns {boolean} True if app is in Demo Mode, false if in Live Mode
 */
export function isDemoMode(): boolean {
  // Get API URL from environment variable
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
  
  // Check if the URL includes 'demo' (case insensitive)
  return apiUrl.toLowerCase().includes('demo');
}

/**
 * Returns the current API base URL from environment
 * 
 * @returns {string} The API base URL
 */
export function getApiBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
  if (typeof window === 'undefined') return configured;

  try {
    const parsed = new URL(configured);
    const pageHost = window.location.hostname;
    const isLoopback = (h: string) => h === 'localhost' || h === '127.0.0.1';
    if (isLoopback(pageHost) && isLoopback(parsed.hostname) && pageHost !== parsed.hostname) {
      parsed.hostname = pageHost;
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    /* keep configured URL verbatim when not a full URL */
  }
  return configured;
}
