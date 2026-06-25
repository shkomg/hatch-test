import { Body, Controller, Module, Post } from "@nestjs/common";

@Controller("vendor-mock")
class VendorMockController {
	@Post("vend")
	vend(@Body() payload: Record<string, unknown>): Record<string, unknown> {
		return payload;
	}
}

@Module({
	controllers: [VendorMockController],
})
export class VendorMockModule {}
