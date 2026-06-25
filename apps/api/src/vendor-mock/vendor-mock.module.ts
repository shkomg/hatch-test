import { Body, Controller, Module, Post } from "@nestjs/common";

class VendorMockPayload {
	mdb_machine!: string;
	dex_qty!: number;
	vendor_price_cents!: number;
	vend_token!: string;
	badge_ref!: string;
}

@Controller("vendor-mock")
class VendorMockController {
	@Post("vend")
	vend(@Body() payload: VendorMockPayload): VendorMockPayload {
		return payload;
	}
}

@Module({
	controllers: [VendorMockController],
})
export class VendorMockModule {}
