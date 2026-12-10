// Test-only exact feature additions; all older workflow hashes remain unchanged.
const additions: Record<string,string[]> = {
  "src/pages/CustomerProfileModal.tsx": [
    "import { useAuth } from \"../auth/AuthContext\";\nimport { CustomerDeleteModal } from \"./CustomerDeleteModal\";\n",
    "  onDeleted,\n",
    "  onDeleted?: () => void;\n",
    "  const { profile } = useAuth();\n  const canDeleteCustomer = profile?.role === \"admin\" && profile.isActive && profile.accountStatus === \"active\";\n  const [deleting, setDeleting] = useState(false);\n",
    "    setDeleting(false);\n",
    "\n  if (canDeleteCustomer && deleting && customer) {\n    return <CustomerDeleteModal key={customer.id} customerId={customer.id} onClose={() => setDeleting(false)} onDeleted={() => { setDeleting(false); onDeleted?.(); onClose(); }} />;\n  }\n",
    "\n          {canDeleteCustomer && <div className=\"flex justify-end\"><Button variant=\"danger\" onClick={() => setDeleting(true)}>보호자 정보 삭제</Button></div>}\n"
  ],
  "src/pages/CustomerManagement.tsx": [
    "import { useAuth } from \"../auth/AuthContext\";\nimport { CustomerDeleteAction } from \"./CustomerDeleteAction\";\nimport { CustomerDeleteModal } from \"./CustomerDeleteModal\";\n",
    "  const { profile } = useAuth();\n  const canDeleteCustomer = profile?.role === \"admin\" && profile.isActive && profile.accountStatus === \"active\";\n  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(null);\n",
    "  };\n\n  const handleCustomerDeleted = () => {\n    setDeletingCustomerId(null);\n    setPage(1);\n    void load();\n",
    "                          {canDeleteCustomer && <CustomerDeleteAction name={customer.name || \"이름 미등록\"} onDelete={() => setDeletingCustomerId(customer.id)} />}\n",
    "                      {canDeleteCustomer && <CustomerDeleteAction name={customer.name || \"이름 미등록\"} onDelete={() => setDeletingCustomerId(customer.id)} />}\n",
    "        onDeleted={handleCustomerDeleted}\n",
    "      {canDeleteCustomer && deletingCustomerId && <CustomerDeleteModal key={deletingCustomerId} customerId={deletingCustomerId} onClose={() => setDeletingCustomerId(null)} onDeleted={handleCustomerDeleted} />}\n"
  ],
  "src/pages/DogManagement.tsx": [
    "        onDeleted={() => void loadData()}\n"
  ]
};
export function normalizeCustomerDeletion(file:string,source:string):string {
 if(file==='src/pages/CustomerManagement.tsx') {
  const after="className=\"mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3\"";
  if(source.split(after).length!==2)throw new Error('CUSTOMER_DELETE_LAYOUT_CHANGED');
  source=source.replace(after,"className=\"mt-4 flex items-center justify-between gap-3 border-t border-border pt-3\"");
 }
 for(const line of additions[file]??[]) {
  if(source.split(line).length!==2)throw new Error("CUSTOMER_DELETE_ENTRY_CHANGED: "+file);
  source=source.replace(line,'');
 }
 return source;
}
