import Album from "./Album";

export default async function AlbumPage({searchParams}: {searchParams: Promise<{goal?:string}>}) {
  const {goal} = await searchParams;
  return <Album key={goal} initialGoal={typeof goal === "string" ? goal : ""} />;
}
