import BlogsDetails from "./_components";
import { gql } from "graphql-tag";
import { graphqlQuery } from "@/lib/graphql-client";
import { GET_DETAIL_BY_SLUG } from "@/queries/blogs";
import { siteConfig } from "@/shared/config/site";
import type { Metadata } from "next";

interface PageProps {
  params: Promise<{ slug: string }>;
}

function resolveOgImage(url?: string | null): string {
  if (!url) return siteConfig.ogImage;
  const trimmed = url.trim();
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return siteConfig.ogImage;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const slugDecode = decodeURIComponent(slug);
  const postUrl = `${siteConfig.url}${encodeURIComponent(slugDecode)}/`;

  try {
    const res = await graphqlQuery(
      GET_DETAIL_BY_SLUG,
      {
        filters: { slug: { eq: slugDecode } },
        status: "PUBLISHED",
      },
      { tags: ["blog"] }
    );
    const blog = res?.blogs?.at(0);
    if (!blog || blog.isComingSoon) {
      return {
        alternates: { canonical: postUrl },
      };
    }

    const title = blog.title?.trim() || siteConfig.name;
    const description = blog.description?.trim() || siteConfig.description;
    const imageUrl = resolveOgImage(blog.image?.url);
    const imageAlt = blog.image?.alternativeText?.trim() || title;
    const isDefaultImage = imageUrl === siteConfig.ogImage;

    return {
      title,
      description,
      alternates: {
        canonical: postUrl,
      },
      openGraph: {
        type: "article",
        locale: "en_US",
        siteName: siteConfig.siteName,
        url: postUrl,
        title,
        description,
        images: [
          {
            url: imageUrl,
            ...(imageUrl.startsWith("https://") ? { secureUrl: imageUrl } : {}),
            ...(isDefaultImage ? { width: 1200, height: 630, type: "image/png" } : {}),
            alt: imageAlt,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [{ url: imageUrl, alt: imageAlt }],
      },
      other: {
        "twitter:domain": "mezon.ai",
        "twitter:url": postUrl,
      },
    };
  } catch {
    return {
      alternates: { canonical: postUrl },
    };
  }
}

// Generate static paths for all blog posts
export async function generateStaticParams() {
  try {
    const GET_ALL_SLUGS = gql`
      query GetAllBlogSlugs($pagination: PaginationArg) {
        blogs_connection(status: PUBLISHED, pagination: $pagination) {
          nodes {
            slug
          }
          pageInfo {
            total
            pageCount
            pageSize
          }
        }
      }
    `;

    // First, get the first page to know how many pages we need
    const firstPageData = await graphqlQuery(GET_ALL_SLUGS);

    const pageInfo = firstPageData?.blogs_connection?.pageInfo;
    if (!pageInfo) {
      console.error("No pageInfo returned from GraphQL");
      return [];
    }

    const { pageCount, total } = pageInfo;
    let allBlogs = firstPageData?.blogs_connection?.nodes || [];

    // If there are more pages, fetch them all
    if (pageCount > 1) {
      const remainingPages = [];
      for (let page = 2; page <= pageCount; page++) {
        remainingPages.push(
          graphqlQuery(GET_ALL_SLUGS, {
            pagination: { page, pageSize: 100 }
          })
        );
      }

      const remainingPagesData = await Promise.all(remainingPages);
      for (const pageData of remainingPagesData) {
        const nodes = pageData?.blogs_connection?.nodes || [];
        allBlogs = [...allBlogs, ...nodes];
      }
    }

    console.log(`✅ Generated static params for ${allBlogs.length} blogs (expected: ${total})`);

    // Verify we got all blogs
    if (allBlogs.length < total) {
      console.warn(`⚠️ Warning: Only fetched ${allBlogs.length} of ${total} blogs. Some pages may be missing.`);
    }

    return allBlogs.map((blog: { slug: string }) => ({
      slug: blog.slug,
    }));
  } catch (error) {
    console.error("Error generating static params:", error);
    return [];
  }
}

const BlogsPageDetail = async ({ params }: PageProps) => {
  const { slug } = await params;
  const slugDecode = decodeURIComponent(slug);

  // For static export, always use PUBLISHED status
  const status = "PUBLISHED";

  return (
    <div className="space-y-8 p-4">
      <BlogsDetails params={{ slug: slugDecode, status }} />
    </div>
  );
};

export default BlogsPageDetail;
