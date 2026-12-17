import { getPhotos } from "@/app/lib/photos";
import { getMosaic } from "@/app/lib/mosaic";
import { ScatteredPile } from "@/app/components/ScatteredPile";

export default function ScatteredPrintsPage() {
  return <ScatteredPile photos={getPhotos()} mosaic={getMosaic()} theme="light" />;
}
