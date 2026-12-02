import { createFileRoute } from '@tanstack/react-router';
import { FormBuilder } from '@/components/form-builder';
import { PageHeader } from '@/components/page-header';
import { useSession } from '@/lib/session';
export const Route = createFileRoute('/form-builder')({component:FormBuilderPage});
function FormBuilderPage(){const user=useSession(s=>s.user)!;if(user.role!=='admin')return <p>Administrator access required.</p>;return <div className="mx-auto max-w-3xl space-y-6"><PageHeader eyebrow="Administrator" title="Form builder" description="Build and edit the asset and inventory forms for each type."/><FormBuilder/></div>}
