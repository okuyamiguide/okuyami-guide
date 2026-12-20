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
	// 取り込みで落ちたアフィリエイトリンクのrel属性を元サイトどおり復活させる。
	// あわせて、広告を押してもサイトに戻れるよう新しいタブで開く（2026-12-20 ユーザー希望）。
	// リンク先URLと計測用画像は変更しない。noreferrerは計測に影響しうるため付けない。
	rewritten = rewritten.replace(/<a\b([^>]*?)>/gi, (tag, attrs) => {
		const href = (attrs.match(/href="([^"]*)"/) || [])[1] || "";
		const isRakutenYahoo = /hb\.afl\.rakuten\.co\.jp|yahoo\.jp\//.test(href);
		const isA8 = /px\.a8\.net/.test(href);
		if (!isRakutenYahoo && !isA8) return tag;
		let add = "";
		if (!/\brel=/.test(attrs))
			add += isRakutenYahoo
				? ' rel="nofollow sponsored noopener"'
				: ' rel="nofollow"';
		if (!/\btarget=/.test(attrs)) add += ' target="_blank"';
		return add ? `<a${add}${attrs}>` : tag;
	});
	// 元々マーカーしていた2か所（移行で指定が落ちた分）を、要点ボックスと同じ色で戻す
	rewritten = rewritten
		.replace(
			"<strong>葬儀社だけは、事前に決めておいてください。</strong>",
			'<strong class="marker-original">葬儀社だけは、事前に決めておいてください。</strong>',
		)
		.replace(
			"<strong>「法定相続情報一覧図」はこの書類の束を一枚に集約</strong>",
			'<strong class="marker-original">「法定相続情報一覧図」はこの書類の束を一枚に集約</strong>',
		);
	return new Response(rewritten, {
		status: response.status,
		headers: response.headers,
	});
});
