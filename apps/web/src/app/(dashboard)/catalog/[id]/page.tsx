export default async function CatalogItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <main className="placeholder">
      <h1>Catalog item {id}</h1>
      <p>
        <small>Placeholder — product detail UI pending design.</small>
      </p>
    </main>
  );
}
