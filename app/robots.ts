import type { MetadataRoute } from "next";

/**
 * El ERP es privado: ningún rastreador debe indexarlo. Complementa el
 * `robots: noindex` de la metadata raíz (decisión D5 de agentic-erp-login-brand).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: "/" },
  };
}
