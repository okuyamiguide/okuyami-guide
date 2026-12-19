import { defineMiddleware } from "astro:middleware";
// 本文画像は元サイトの wp-content/uploads を指したまま取り込まれている。
// 実ファイルは public/media/files/ に取り込み済みのため、
// HTML内の絶対URLを自サイト内パスへ書き換える。
export const onRequest = defineMiddleware(async (context, next) => {
	// 管理画面の下書きプレビューは /posts/<slug>?_preview=<署名トークン> 形式で開く。
	// ここで /<slug>/ へ301するとトークンが落ちて下書き本文が表示されないため、
	// プレビュー時はリダイレクトせずテンプレートをそのまま描画する。
	const isPreview = context.url.searchParams.has("_preview");
	const m = context.url.pathname.match(/^\/(?:posts|pages)\/([^/]+)\/?$/);
	if (m && !isPreview && !context.url.searchParams.has("via")) return context.redirect(`/${m[1]}/`, 301);
	// 元サイトでは目次ページ /saitomap/ はトップ / へ301（トップ自体が目次）
	if (!isPreview && /^\/saitomap\/?$/.test(context.url.pathname)) return context.redirect("/", 301);
	const response = await next();
	const type = response.headers.get("content-type") || "";
	if (!type.includes("text/html")) return response;
	const html = await response.text();
	let rewritten = html
		.replaceAll("https://okuyamiguide.com/wp-content/uploads/", "/media/files/")
		.replaceAll("http://okuyamiguide.com/wp-content/uploads/", "/media/files/");
	// 取り込みで落ちたアフィリエイトリンクのrel属性を元サイトどおり復活させる
	rewritten = rewritten.replace(/<a\b([^>]*?)>/gi, (tag, attrs) => {
		if (/\brel=/.test(attrs)) return tag;
		const href = (attrs.match(/href="([^"]*)"/) || [])[1] || "";
		if (/hb\.afl\.rakuten\.co\.jp|yahoo\.jp\//.test(href))
			return `<a rel="nofollow sponsored noopener"${attrs}>`;
		if (/px\.a8\.net/.test(href)) return `<a rel="nofollow"${attrs}>`;
		return tag;
	});
	return new Response(rewritten, {
		status: response.status,
		headers: response.headers,
	});
});
