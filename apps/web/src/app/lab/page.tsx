import { AeonStudio } from '@/components/AeonStudio';
import { Navigation, Footer } from '@/components/Orbit';
export default function LabPage() {
  return (
    <div className="lab-frame">
      <Navigation page="lab" />
      <AeonStudio />
      <Footer />
    </div>
  );
}
